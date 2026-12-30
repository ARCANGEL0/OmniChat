#!/bin/sh
# Starts OmniChat Bridge with the Python on this Mac. Keep this window open while you use OmniChat.
cd "$(dirname "$0")" || exit 1
if ! [ -f server.py ]; then
  echo "Extract the whole zip first, then open Start OmniChat Bridge from the extracted folder."
elif command -v python3 >/dev/null 2>&1; then
  python3 server.py "$@"
else
  echo "Python 3 isn't installed. Get it from https://www.python.org/downloads/ and open this again."
fi
echo
printf "Press Enter to close this window."
read -r _
