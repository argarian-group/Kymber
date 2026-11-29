package main

import (
	"fmt"
	"os"
	"os/exec"
	"os/signal"
	"syscall"
	"time"
)

type childExit struct {
	cmd *exec.Cmd
	err error
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run() error {
	api := exec.Command("/api")
	server := exec.Command("/server")
	server.Env = []string{
		"PATH=" + os.Getenv("PATH"),
		"KYMBER_API_URL=" + envOr("KYMBER_API_URL", "http://127.0.0.1:8080"),
		"KYMBER_SERVER_TOKEN_FILE=" + os.Getenv("KYMBER_SERVER_TOKEN_FILE"),
	}
	commands := []*exec.Cmd{api, server}
	done := make(chan childExit, len(commands))
	for _, cmd := range commands {
		cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
		if err := cmd.Start(); err != nil {
			stop(commands, nil, done)
			return fmt.Errorf("could not start %s: %w", cmd.Path, err)
		}
		go func(cmd *exec.Cmd) { done <- childExit{cmd, cmd.Wait()} }(cmd)
	}
	signals := make(chan os.Signal, 1)
	signal.Notify(signals, syscall.SIGINT, syscall.SIGTERM)
	defer signal.Stop(signals)
	select {
	case sig := <-signals:
		stop(commands, nil, done)
		fmt.Fprintf(os.Stderr, "received %s, stopped Kymber processes\n", sig)
		return nil
	case exited := <-done:
		stop(commands, exited.cmd, done)
		if exited.err != nil {
			return fmt.Errorf("%s stopped: %w", exited.cmd.Path, exited.err)
		}
		return fmt.Errorf("%s stopped unexpectedly", exited.cmd.Path)
	}
}

func envOr(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

func stop(commands []*exec.Cmd, exited *exec.Cmd, done <-chan childExit) {
	pending := 0
	for _, cmd := range commands {
		if cmd.Process != nil && cmd != exited {
			pending++
			_ = cmd.Process.Signal(syscall.SIGTERM)
		}
	}
	timer := time.NewTimer(10 * time.Second)
	defer timer.Stop()
	for pending > 0 {
		select {
		case <-done:
			pending--
		case <-timer.C:
			for _, cmd := range commands {
				if cmd.Process != nil && cmd != exited {
					_ = cmd.Process.Kill()
				}
			}
			for pending > 0 {
				<-done
				pending--
			}
			return
		}
	}
}
