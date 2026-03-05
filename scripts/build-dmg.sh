#!/bin/bash

# ═══════════════════════════════════════════════════════════════════════
# QwertySwitcher — Quick Build Script
# ═══════════════════════════════════════════════════════════════════════
#
# Usage:
#   ./scripts/build-dmg.sh [universal|arm64|x64|all]
#
# Examples:
#   ./scripts/build-dmg.sh                # Universal build (default)
#   ./scripts/build-dmg.sh universal      # Universal (M + Intel)
#   ./scripts/build-dmg.sh arm64          # Apple Silicon only
#   ./scripts/build-dmg.sh x64            # Intel only
#   ./scripts/build-dmg.sh all            # macOS + Windows
#

set -e

BOLD='\033[1m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m'

BUILD_TYPE="${1:-arm64}"

echo ""
echo -e "${BOLD}${BLUE}QwertySwitcher — Build${NC}"
echo "══════════════════════════════════════════"
echo ""

# ─── Validate build type ──────────────────────────────────────────────
case "$BUILD_TYPE" in
  universal)
    echo -e "Target: ${GREEN}Universal Binary${NC} (Apple Silicon + Intel)"
    SCRIPT="electron:build:mac:universal"
    ;;
  arm64)
    echo -e "Target: ${GREEN}Apple Silicon${NC} (M1/M2/M3 only)"
    SCRIPT="electron:build:mac:arm64"
    ;;
  x64)
    echo -e "Target: ${GREEN}Intel${NC} (x64 only)"
    SCRIPT="electron:build:mac:x64"
    ;;
  all)
    echo -e "Target: ${GREEN}All Platforms${NC} (macOS Universal + Windows)"
    SCRIPT="electron:build:all"
    ;;
  *)
    echo -e "${YELLOW}Unknown build type: $BUILD_TYPE${NC}"
    echo ""
    echo "Usage: $0 [universal|arm64|x64|all]"
    exit 1
    ;;
esac

echo ""

# ─── Check for pnpm ───────────────────────────────────────────────────
if command -v pnpm &> /dev/null; then
  PKG_MANAGER="pnpm"
elif command -v npm &> /dev/null; then
  PKG_MANAGER="npm"
  echo -e "${YELLOW}Warning: pnpm not found, using npm${NC}"
  echo ""
else
  echo "Error: Neither pnpm nor npm found"
  exit 1
fi

# ─── Pre-build check ─────────────────────────────────────────────────
echo -e "${BOLD}Running pre-build checks...${NC}"
echo ""

if [ -f "scripts/pre-build-check.sh" ]; then
  bash scripts/pre-build-check.sh || exit 1
else
  echo -e "${YELLOW}Warning: pre-build-check.sh not found, skipping checks${NC}"
  echo ""
fi

# ─── Build ────────────────────────────────────────────────────────────
echo ""
echo -e "${BOLD}Starting build...${NC}"
echo ""

START_TIME=$(date +%s)

if [ "$PKG_MANAGER" = "pnpm" ]; then
  pnpm run "$SCRIPT"
else
  npm run "$SCRIPT"
fi

END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))

# ─── Success ──────────────────────────────────────────────────────────
echo ""
echo "══════════════════════════════════════════"
echo -e "${GREEN}${BOLD}✓ Build completed in ${DURATION}s${NC}"
echo ""
echo "Output files:"
echo ""

if [ -d "release" ]; then
  ls -lh release/*.dmg 2>/dev/null || echo "  No .dmg files found"
  ls -lh release/*.zip 2>/dev/null || echo "  No .zip files found"
  ls -lh release/*.exe 2>/dev/null || true
else
  echo "  release/ directory not found"
fi

echo ""
echo "Next steps:"
echo "  1. Test the .dmg installer on different Macs"
echo "  2. Verify the app runs on both M-chip and Intel Macs (if universal)"
echo "  3. For distribution: Sign and notarize with Apple Developer ID"
echo ""