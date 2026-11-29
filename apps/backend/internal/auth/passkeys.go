package auth

import (
	"bytes"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-sql-driver/mysql"
	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/webauthn"
)

type passkeyUser struct {
	User
	credentials []webauthn.Credential
}

func (u passkeyUser) WebAuthnID() []byte          { return []byte(strconv.FormatUint(u.ID, 10)) }
func (u passkeyUser) WebAuthnName() string        { return u.Email }
func (u passkeyUser) WebAuthnDisplayName() string { return u.Username }
func (u passkeyUser) WebAuthnCredentials() []webauthn.Credential {
	return u.credentials
}

type passkey struct {
	ID         string     `json:"id"`
	Name       string     `json:"name"`
	CreatedAt  time.Time  `json:"created_at"`
	LastUsedAt *time.Time `json:"last_used_at"`
}

type passkeyChallenge struct {
	Name    string
	Session webauthn.SessionData
	RPID    string
	Origin  string
}

func (h *Handler) registerPasskeyRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/account/passkeys", h.listPasskeys)
	mux.HandleFunc("POST /api/account/passkeys/begin", h.beginPasskeyRegistration)
	mux.HandleFunc("POST /api/account/passkeys/finish", h.finishPasskeyRegistration)
	mux.HandleFunc("DELETE /api/account/passkeys/{passkeyID}", h.deletePasskey)
	mux.HandleFunc("GET /api/auth/passkeys/available", h.passkeysAvailable)
	mux.HandleFunc("POST /api/auth/passkeys/begin", h.beginPasskeyLogin)
	mux.HandleFunc("POST /api/auth/passkeys/finish", h.finishPasskeyLogin)
}

func (h *Handler) listPasskeys(w http.ResponseWriter, r *http.Request) {
	user, ok := h.sessionUser(w, r)
	if !ok {
		return
	}
	rows, err := h.db.QueryContext(r.Context(), "SELECT id, name, created_at, last_used_at FROM user_passkeys WHERE user_id = ? ORDER BY created_at DESC", user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not list passkeys")
		return
	}
	defer rows.Close()
	passkeys := make([]passkey, 0)
	for rows.Next() {
		var item passkey
		var id uint64
		if err := rows.Scan(&id, &item.Name, &item.CreatedAt, &item.LastUsedAt); err != nil {
			writeError(w, http.StatusInternalServerError, "could not read passkeys")
			return
		}
		item.ID = strconv.FormatUint(id, 10)
		passkeys = append(passkeys, item)
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "could not read passkeys")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"passkeys": passkeys})
}

func (h *Handler) beginPasskeyRegistration(w http.ResponseWriter, r *http.Request) {
	user, ok := h.sessionUser(w, r)
	if !ok {
		return
	}
	account, err := h.loadPasskeyUser(r, user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not load account passkeys")
		return
	}
	wa, rpID, origin, err := newWebAuthn(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "could not determine the passkey origin")
		return
	}
	creation, session, err := wa.BeginRegistration(account, webauthn.WithResidentKeyRequirement(protocol.ResidentKeyRequirementRequired), webauthn.WithPublicKeyCredentialHints([]protocol.PublicKeyCredentialHints{protocol.PublicKeyCredentialHintClientDevice, protocol.PublicKeyCredentialHintHybrid}))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not begin passkey registration")
		return
	}
	challengeID, err := h.savePasskeyChallenge(r, user.ID, "register", *session, rpID, origin)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not save passkey challenge")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"challenge_id": challengeID, "options": creation.Response})
}

func (h *Handler) finishPasskeyRegistration(w http.ResponseWriter, r *http.Request) {
	user, ok := h.sessionUser(w, r)
	if !ok {
		return
	}
	name := strings.TrimSpace(r.URL.Query().Get("name"))
	if name == "" || utf8.RuneCountInString(name) > 80 {
		writeError(w, http.StatusBadRequest, "passkey name is required and must be at most 80 characters")
		return
	}
	if !h.checkCurrentPassword(w, r, user.ID, r.Header.Get("X-Kymber-Current-Password")) {
		return
	}
	challenge, tx, err := h.consumePasskeyChallenge(r, r.URL.Query().Get("challenge_id"), "register", user.ID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "passkey registration expired; try again")
		return
	}
	defer tx.Rollback()
	if !passkeyOriginMatches(r, challenge.Origin) {
		writeError(w, http.StatusBadRequest, "passkey origin does not match")
		return
	}
	wa, err := newWebAuthnForOrigin(challenge.RPID, challenge.Origin)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not verify passkey origin")
		return
	}
	account, err := h.loadPasskeyUser(r, user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not load account passkeys")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	credential, err := wa.FinishRegistration(account, challenge.Session, r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "passkey registration failed")
		return
	}
	credentialJSON, err := json.Marshal(credential)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not save passkey")
		return
	}
	result, err := tx.ExecContext(r.Context(), "INSERT INTO user_passkeys (user_id, name, credential_id, credential_json) VALUES (?, ?, ?, ?)", user.ID, name, credential.ID, credentialJSON)
	if err != nil {
		var mysqlErr *mysql.MySQLError
		if errors.As(err, &mysqlErr) && mysqlErr.Number == 1062 {
			writeError(w, http.StatusConflict, "this passkey is already registered")
		} else {
			writeError(w, http.StatusInternalServerError, "could not save passkey")
		}
		return
	}
	id, err := result.LastInsertId()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not save passkey")
		return
	}
	if err := tx.Commit(); err != nil {
		writeError(w, http.StatusInternalServerError, "could not save passkey")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"id": strconv.FormatInt(id, 10)})
}

func (h *Handler) deletePasskey(w http.ResponseWriter, r *http.Request) {
	user, ok := h.sessionUser(w, r)
	if !ok {
		return
	}
	id, err := strconv.ParseUint(r.PathValue("passkeyID"), 10, 64)
	if err != nil {
		writeError(w, http.StatusNotFound, "passkey not found")
		return
	}
	result, err := h.db.ExecContext(r.Context(), "DELETE FROM user_passkeys WHERE id = ? AND user_id = ?", id, user.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not remove passkey")
		return
	}
	deleted, err := result.RowsAffected()
	if err != nil || deleted == 0 {
		writeError(w, http.StatusNotFound, "passkey not found")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) passkeysAvailable(w http.ResponseWriter, r *http.Request) {
	var available bool
	if err := h.db.QueryRowContext(r.Context(), "SELECT EXISTS(SELECT 1 FROM user_passkeys)").Scan(&available); err != nil {
		writeError(w, http.StatusInternalServerError, "could not check passkey availability")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"available": available})
}

func (h *Handler) beginPasskeyLogin(w http.ResponseWriter, r *http.Request) {
	wa, rpID, origin, err := newWebAuthn(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "could not determine the passkey origin")
		return
	}
	assertion, session, err := wa.BeginDiscoverableLogin(webauthn.WithUserVerification(protocol.VerificationPreferred), webauthn.WithAssertionPublicKeyCredentialHints([]protocol.PublicKeyCredentialHints{protocol.PublicKeyCredentialHintClientDevice, protocol.PublicKeyCredentialHintHybrid}))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not begin passkey login")
		return
	}
	challengeID, err := h.savePasskeyChallenge(r, 0, "login", *session, rpID, origin)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not save passkey challenge")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"challenge_id": challengeID, "options": assertion.Response})
}

func (h *Handler) finishPasskeyLogin(w http.ResponseWriter, r *http.Request) {
	challenge, tx, err := h.consumePasskeyChallenge(r, r.URL.Query().Get("challenge_id"), "login", 0)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "passkey login expired; try again")
		return
	}
	defer tx.Rollback()
	if !passkeyOriginMatches(r, challenge.Origin) {
		writeError(w, http.StatusUnauthorized, "passkey login failed")
		return
	}
	wa, err := newWebAuthnForOrigin(challenge.RPID, challenge.Origin)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not verify passkey origin")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	resolved, credential, err := wa.FinishPasskeyLogin(func(rawID, userHandle []byte) (webauthn.User, error) {
		id, err := strconv.ParseUint(string(userHandle), 10, 64)
		if err != nil {
			return nil, errors.New("invalid passkey user")
		}
		account, err := h.loadPasskeyUser(r, id)
		if err != nil {
			return nil, err
		}
		for _, stored := range account.credentials {
			if bytes.Equal(stored.ID, rawID) {
				return account, nil
			}
		}
		return nil, errors.New("passkey does not belong to user")
	}, challenge.Session, r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "passkey login failed")
		return
	}
	account := resolved.(passkeyUser)
	credentialJSON, err := json.Marshal(credential)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not update passkey")
		return
	}
	if _, err := tx.ExecContext(r.Context(), "UPDATE user_passkeys SET credential_json = ?, last_used_at = UTC_TIMESTAMP(6) WHERE user_id = ? AND credential_id = ?", credentialJSON, account.ID, credential.ID); err != nil {
		writeError(w, http.StatusInternalServerError, "could not update passkey")
		return
	}
	token, expiresAt, err := createSession(r, tx, account.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not create session")
		return
	}
	if err := tx.Commit(); err != nil {
		writeError(w, http.StatusInternalServerError, "could not create session")
		return
	}
	setSessionCookie(w, r, token, expiresAt)
	writeJSON(w, http.StatusOK, map[string]User{"user": account.User})
}

func (h *Handler) loadPasskeyUser(r *http.Request, id uint64) (passkeyUser, error) {
	var user passkeyUser
	if err := h.db.QueryRowContext(r.Context(), "SELECT id, username, email, is_root FROM users WHERE id = ?", id).Scan(&user.ID, &user.Username, &user.Email, &user.IsRoot); err != nil {
		return passkeyUser{}, err
	}
	rows, err := h.db.QueryContext(r.Context(), "SELECT credential_json FROM user_passkeys WHERE user_id = ?", id)
	if err != nil {
		return passkeyUser{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var raw []byte
		var credential webauthn.Credential
		if err := rows.Scan(&raw); err != nil {
			return passkeyUser{}, err
		}
		if err := json.Unmarshal(raw, &credential); err != nil {
			return passkeyUser{}, err
		}
		user.credentials = append(user.credentials, credential)
	}
	return user, rows.Err()
}

func (h *Handler) savePasskeyChallenge(r *http.Request, userID uint64, purpose string, session webauthn.SessionData, rpID, origin string) (string, error) {
	idBytes := make([]byte, 32)
	if _, err := rand.Read(idBytes); err != nil {
		return "", err
	}
	id := base64.RawURLEncoding.EncodeToString(idBytes)
	sessionJSON, err := json.Marshal(session)
	if err != nil {
		return "", err
	}
	var nullableUser any
	if userID != 0 {
		nullableUser = userID
	}
	if _, err := h.db.ExecContext(r.Context(), "DELETE FROM passkey_challenges WHERE expires_at <= UTC_TIMESTAMP(6)"); err != nil {
		return "", err
	}
	_, err = h.db.ExecContext(r.Context(), "INSERT INTO passkey_challenges (id, user_id, purpose, session_json, rp_id, origin, expires_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6) + INTERVAL 5 MINUTE)", id, nullableUser, purpose, sessionJSON, rpID, origin)
	return id, err
}

func (h *Handler) consumePasskeyChallenge(r *http.Request, id, purpose string, userID uint64) (passkeyChallenge, *sql.Tx, error) {
	if len(id) != 43 {
		return passkeyChallenge{}, nil, errors.New("invalid challenge")
	}
	tx, err := h.db.BeginTx(r.Context(), nil)
	if err != nil {
		return passkeyChallenge{}, nil, err
	}
	challenge := passkeyChallenge{}
	var sessionJSON []byte
	var userIDValue sql.NullInt64
	if err := tx.QueryRowContext(r.Context(), "SELECT user_id, session_json, rp_id, origin FROM passkey_challenges WHERE id = ? AND purpose = ? AND expires_at > UTC_TIMESTAMP(6) FOR UPDATE", id, purpose).Scan(&userIDValue, &sessionJSON, &challenge.RPID, &challenge.Origin); err != nil {
		tx.Rollback()
		return passkeyChallenge{}, nil, err
	}
	if userID != 0 && (!userIDValue.Valid || uint64(userIDValue.Int64) != userID) || userID == 0 && userIDValue.Valid {
		tx.Rollback()
		return passkeyChallenge{}, nil, errors.New("challenge owner mismatch")
	}
	if err := json.Unmarshal(sessionJSON, &challenge.Session); err != nil {
		tx.Rollback()
		return passkeyChallenge{}, nil, err
	}
	if _, err := tx.ExecContext(r.Context(), "DELETE FROM passkey_challenges WHERE id = ?", id); err != nil {
		tx.Rollback()
		return passkeyChallenge{}, nil, err
	}
	return challenge, tx, nil
}

func newWebAuthn(r *http.Request) (*webauthn.WebAuthn, string, string, error) {
	origin := strings.TrimSpace(r.Header.Get("Origin"))
	if origin == "" {
		scheme := "https"
		if !secureRequest(r) {
			scheme = "http"
		}
		origin = scheme + "://" + r.Host
	}
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Hostname() == "" || parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" || parsed.Path != "" && parsed.Path != "/" || parsed.Scheme != "https" && parsed.Scheme != "http" {
		return nil, "", "", errors.New("invalid origin")
	}
	origin = strings.TrimSuffix(parsed.Scheme+"://"+parsed.Host, "/")
	wa, err := newWebAuthnForOrigin(parsed.Hostname(), origin)
	return wa, parsed.Hostname(), origin, err
}

func newWebAuthnForOrigin(rpID, origin string) (*webauthn.WebAuthn, error) {
	return webauthn.New(&webauthn.Config{RPID: rpID, RPDisplayName: "Kymber", RPOrigins: []string{origin}, AuthenticatorSelection: webauthn.SelectAuthenticator("", protocol.ResidentKeyRequired(), "preferred"), Timeouts: webauthn.TimeoutsConfig{Login: webauthn.TimeoutConfig{Enforce: true}, Registration: webauthn.TimeoutConfig{Enforce: true}}})
}

func passkeyOriginMatches(r *http.Request, expected string) bool {
	_, _, origin, err := newWebAuthn(r)
	return err == nil && origin == expected
}
