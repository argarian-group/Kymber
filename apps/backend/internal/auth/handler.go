package auth

import (
	"database/sql"
	"net/http"
)

type Handler struct {
	db            *sql.DB
	secureOnboard bool
}

type User struct {
	ID       uint64 `json:"id,string"`
	Username string `json:"username"`
	Email    string `json:"email"`
	IsRoot   bool   `json:"is_root"`
}

func New(db *sql.DB, secureOnboard bool) *Handler {
	return &Handler{db: db, secureOnboard: secureOnboard}
}

func OnboardingPending(db *sql.DB) (bool, error) {
	var exists bool
	err := db.QueryRow("SELECT EXISTS(SELECT 1 FROM users)").Scan(&exists)
	return !exists, err
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/onboarding", h.onboardingStatus)
	mux.HandleFunc("POST /api/onboarding", h.onboard)
	mux.HandleFunc("POST /api/auth/register", h.register)
	mux.HandleFunc("POST /api/invitations/accept", h.acceptInvitation)
	mux.HandleFunc("POST /api/auth/login", h.login)
	mux.HandleFunc("POST /api/auth/logout", h.logout)
	mux.HandleFunc("GET /api/auth/me", h.me)
	mux.HandleFunc("PUT /api/account/profile", h.updateProfile)
	mux.HandleFunc("GET /api/account/avatar", h.getAvatar)
	mux.HandleFunc("PUT /api/account/password", h.updatePassword)
	mux.HandleFunc("GET /api/account/tokens", h.listAPITokens)
	mux.HandleFunc("POST /api/account/tokens", h.createAPIToken)
	mux.HandleFunc("DELETE /api/account/tokens/{tokenID}", h.deleteAPIToken)
	mux.HandleFunc("GET /api/settings/registration", h.getRegistration)
	mux.HandleFunc("PUT /api/settings/registration", h.setRegistration)
	mux.HandleFunc("GET /api/settings/users", h.listUsers)
	mux.HandleFunc("POST /api/settings/users", h.createManagedUser)
	mux.HandleFunc("PUT /api/settings/users/{userID}", h.updateManagedUser)
	mux.HandleFunc("DELETE /api/settings/users/{userID}", h.deleteManagedUser)
	mux.HandleFunc("PUT /api/settings/users/{userID}/password", h.resetManagedUserPassword)
	mux.HandleFunc("GET /api/settings/update", h.getUpdate)
	mux.HandleFunc("GET /api/settings/panel-domain", h.getPanelDomain)
	mux.HandleFunc("PUT /api/settings/panel-domain", h.setPanelDomain)
	mux.HandleFunc("GET /api/settings/panel-domain/dns", h.checkPanelDomainDNS)
	h.registerPasskeyRoutes(mux)
	mux.HandleFunc("GET /internal/traefik/panel-domain", h.panelTraefikConfig)
}
