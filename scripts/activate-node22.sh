#!/bin/sh

# Source this file from the UACEE repository to activate the project-scoped
# Node 22.23.5/npm 10.9.9 installation for the current shell only.

uacee_node22_root="${UACEE_NODE22_ROOT:-$HOME/.local/share/uacee-core/node-v22.23.5-darwin-arm64}"
uacee_node22_bin="$uacee_node22_root/bin"

if [ ! -x "$uacee_node22_bin/node" ] || [ ! -x "$uacee_node22_bin/npm" ]; then
  echo "UACEE Node 22 runtime not found at $uacee_node22_root" >&2
  echo "Provision Node v22.23.5 from the official archive, then source this file again." >&2
  return 1 2>/dev/null || exit 1
fi

case ":$PATH:" in
  *":$uacee_node22_bin:"*) ;;
  *) PATH="$uacee_node22_bin:$PATH" ;;
esac

export PATH
export UACEE_NODE22_ACTIVE=1

unset uacee_node22_root uacee_node22_bin
