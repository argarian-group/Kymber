package services

import (
	"crypto/sha256"
	"encoding/hex"
	"strings"

	"kymber/backend/internal/templates"
)

// canSwapDeploy reports whether the new container can run next to the old one during a deploy.
// Two containers cannot share a data volume or a published port.
func canSwapDeploy(t templates.Template, storages []serviceStorage, ports []servicePort) bool {
	return t.DataPath == "" && len(storages) == 0 && len(ports) == 0
}

// swapCleanupCommand undoes an interrupted swap: it leaves one container, named $n.
const swapCleanupCommand = `docker inspect "$n" >/dev/null 2>&1 || docker rename "$c" "$n" >/dev/null 2>&1 || true; docker rm -f "$c" >/dev/null 2>&1 || true; `

// swapPrepareCommand keeps the running container unless its routes differ from the new ones:
// Traefik drops a router declared twice with different settings.
func swapPrepareCommand(routes string) string {
	return swapCleanupCommand +
		`test "$(docker inspect --format '{{index .Config.Labels "kymber.routes"}}' "$n" 2>/dev/null)" = ` + shellQuote(routes) + ` || docker rm -f "$n" >/dev/null 2>&1 || true; ` +
		`if docker inspect "$n" >/dev/null 2>&1; then kept=` + shellQuote(" "+templates.KeptPreviousMessage) + `; fi; `
}

// swapFinishCommand retires the old container. Traefik needs about 2 seconds to pick up the new one.
func swapFinishCommand(healthCmd string) string {
	command := `; if test -n "$kept"; then `
	if healthCmd == "" {
		command += `sleep 10; test "$(docker inspect --format '{{.State.Running}} {{.RestartCount}}' "$c")" = 'true 0' || fail 'Container stopped right after starting.'; `
	} else {
		command += `sleep 4; `
	}
	return command + `docker stop "$n" >/dev/null; docker rm "$n" >/dev/null; fi; docker rename "$c" "$n"`
}

func routesFingerprint(labels []string) string {
	if len(labels) == 0 {
		return ""
	}
	sum := sha256.Sum256([]byte(strings.Join(labels, "\n")))
	return hex.EncodeToString(sum[:8])
}
