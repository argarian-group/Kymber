package services

import (
	"context"
	"net/http"
	"time"
)

const updateDir = `"$HOME/.local/share/kymber"`
const updateLog = updateDir + `/update.log`

// The script runs detached on the host because `docker compose up` replaces this backend container mid-update.
const updateScript = `set -euo pipefail
trap 'echo KYMBER_UPDATE_FAILED' ERR
exec 9>"$HOME/.local/share/kymber/update.lock"
flock -n 9 || { echo 'another update is already running'; echo KYMBER_UPDATE_FAILED; exit 1; }
cd "$1"
echo 'Saving a copy of the database...'
docker exec "$2" sh -c 'mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" --databases "$MARIADB_DATABASE" --single-transaction --routines --events' | gzip > "$HOME/.local/share/kymber/pre-update-$(date +%Y%m%d%H%M%S).sql.gz"
echo 'Running the Kymber installer...'
curl -fsSL https://raw.githubusercontent.com/argarian-group/Kymber/main/install.sh | KYMBER_INSTALL_DIR="$1" bash
echo KYMBER_UPDATE_OK`

func platformUpdateCommand(project string) string {
	return "set -eu; c=$(docker ps -q --filter label=com.docker.compose.project=" + shellQuote(project) + " --filter label=com.docker.compose.service=mariadb | head -n 1); " +
		"[ -n \"$c\" ] || { echo 'could not find the Kymber database container' >&2; exit 1; }; " +
		`dir=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$c"); ` +
		"[ -f \"$dir/docker-compose.yml\" ] || { echo 'could not find the Kymber installation directory' >&2; exit 1; }; " +
		"mkdir -p " + updateDir + "; nohup setsid bash -c " + shellQuote(updateScript) + " update \"$dir\" \"$c\" </dev/null >" + updateLog + " 2>&1 &"
}

func (h *Handler) startPlatformUpdate(w http.ResponseWriter, r *http.Request) {
	if !requireRoot(w, r) {
		return
	}
	serverID, err := h.localServerID(r.Context())
	if err != nil {
		writeError(w, http.StatusConflict, err.Error())
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	if _, err := h.executeSSH(ctx, serverID, platformUpdateCommand(composeProjectName())); err != nil {
		writeError(w, http.StatusBadGateway, "could not start the update: "+err.Error())
		return
	}
	w.WriteHeader(http.StatusAccepted)
}

func (h *Handler) platformUpdateLog(w http.ResponseWriter, r *http.Request) {
	if !requireRoot(w, r) {
		return
	}
	serverID, err := h.localServerID(r.Context())
	if err != nil {
		writeError(w, http.StatusConflict, err.Error())
		return
	}
	output, err := h.executeSSH(r.Context(), serverID, "tail -n 30 "+updateLog+" 2>/dev/null || true")
	if err != nil {
		writeError(w, http.StatusBadGateway, "could not read the update log: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"log": string(output)})
}
