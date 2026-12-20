VERSION  := $(shell node -p "require('./package.json').version")
ORCA_DIR := orca-plugin
ORCA_PKG := dist/orca-agent-ulanzi-orca-plugin-$(VERSION).zip
US_DIR   := packages/ustudio-plugin/com.ulanzi.ulanzistudio.orcaagent.ulanziPlugin
US_PKG   := dist/orca-agent-ulanzi-ustudio-plugin-$(VERSION).zip

.PHONY: all build package package-orca package-ustudio service test contract replay replay-a check install clean

all: build

# The service bundle, and both plugins packed into dist/.
build: service package

service:
	pnpm service:build

package: package-orca package-ustudio
	cp scripts/collect-diagnostics.mjs dist/

# Contract tests need a running Orca, so they are not part of test (CI has none).
test:
	pnpm test
	pnpm test:integration

contract:
	pnpm test:contract

# Replay scenarios in test/replay (see docs/replay.md); ARGS="--update" rewrites snapshots.
replay:
	pnpm replay $(ARGS)

# Plugin A scenarios on Orca's own test kit: local only, needs Orca >= 1.4.251 installed.
replay-a:
	pnpm orca:build
	pnpm replay-a

check:
	pnpm typecheck
	$(MAKE) test

# Linux: the service as a systemd user unit (DRIVER=u-studio for Ulanzi Studio).
install:
	scripts/install-linux.sh --driver $(or $(DRIVER),ulanzi-daemon)

# The zip carries the committed bundle (what the Git install runs too), never the sources it is built from.
package-orca:
	pnpm orca:check
	mkdir -p dist
	rm -f $(ORCA_PKG)
	cd $(ORCA_DIR) && zip -qr ../$(ORCA_PKG) . -x '*.DS_Store' 'src/*' '.orca/*'
	@echo "Built $(ORCA_PKG)"

# The Ulanzi Studio plugin folder, zipped with its folder name: unzip it into Ulanzi Studio's Plugins folder.
package-ustudio:
	pnpm ustudio:build
	mkdir -p dist
	rm -f $(US_PKG)
	cd $(dir $(US_DIR)) && zip -qr $(CURDIR)/$(US_PKG) $(notdir $(US_DIR)) -x '*.DS_Store'
	@echo "Built $(US_PKG)"

clean:
	rm -rf dist packages/ulanzi-service/dist
