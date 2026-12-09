#!/bin/sh
# Stands in for saldo and wacli in the tests of the runner. The first argument says what to do:
#   answer <exit code> <argument>...  prints each remaining argument on its own line, "on stderr" on stderr, and exits
#                                     with <exit code>
#   flood                             prints 2 MiB of "x", more than Node keeps by default
#   hang                              waits far longer than any test lets it
case "$1" in
  answer)
    code=$2
    shift 2
    printf '%s\n' "$@"
    printf 'on stderr\n' >&2
    exit "$code"
    ;;
  flood) head -c 2097152 /dev/zero | tr '\0' x ;;
  hang) exec sleep 60 ;;
esac
