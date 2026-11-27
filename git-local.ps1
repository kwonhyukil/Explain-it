$repoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
& git --git-dir="$repoRoot/.git-local" --work-tree="$repoRoot" @args
exit $LASTEXITCODE
