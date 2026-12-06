# Build the Kotlin sidecar jar from pinned upstream sources + Tansen's overlay.
# Windows port of scripts/build-sidecar.sh (same gates, pins, and outputs).
#
# Output: apps/desktop/src-tauri/resources/sidecar-all.jar (a Tauri bundle
# resource, shipped inside the packaged app) plus a trimmed jlink JRE at
# apps/desktop/src-tauri/resources/jre (launcher: jre\bin\java.exe).
#
# Env:
#   UPSTREAM_REF   upstream tag/commit to build against (default: v1.9.1)
#   UPSTREAM_DIR   where the upstream checkout lives / should be cloned
#                  (default: the BitChord sibling checkout)
#   JAVA_HOME      JDK 17 home (required by Gradle)
#   ANDROID_HOME   Android SDK (default: %LOCALAPPDATA%\Android\Sdk)
#
# SPDX-License-Identifier: GPL-3.0-or-later
$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$Ref = if ($env:UPSTREAM_REF) { $env:UPSTREAM_REF } else { "v1.9.1" }
# Content identity of the upstream the shipped jar is built from. Keep in
# sync with scripts/build-sidecar.sh and .github/workflows/ci.yml.
$UpstreamSha = if ($env:UPSTREAM_SHA) { $env:UPSTREAM_SHA } else { "7f45c768a461fd7e68bf4613f71e8a767e643d4c" }
$Up = if ($env:UPSTREAM_DIR) { $env:UPSTREAM_DIR } else { Join-Path (Split-Path $RepoRoot -Parent) "BitChord" }
$Overlay = Join-Path $RepoRoot "sidecar-overlay"
$Out = Join-Path $RepoRoot "apps/desktop/src-tauri/resources"

if (-not (Test-Path (Join-Path $Overlay "sidecar"))) {
    Write-Error "overlay missing: $(Join-Path $Overlay 'sidecar')"
    exit 1
}

# --- upstream checkout at the pinned ref -------------------------------------
if (-not (Test-Path (Join-Path $Up ".git"))) {
    Write-Host "cloning upstream $Ref into $Up"
    git clone --depth 1 --branch $Ref https://github.com/kushagrasinghx/BitChord $Up
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} else {
    # A dirty or custom checkout is the developer's live tree: never clobber it.
    $dirty = git -C $Up status --porcelain
    if ($dirty) {
        Write-Error "ERROR: $Up has uncommitted changes; commit/stash them or point UPSTREAM_DIR at a clean checkout."
        exit 1
    }
    $current = (git -C $Up rev-parse HEAD).Trim()
    $target = git -C $Up rev-parse --verify --quiet "$Ref^{commit}" 2>$null
    if (-not $target) {
        git -C $Up fetch --depth 1 origin tag $Ref
        $target = (git -C $Up rev-parse --verify --quiet "$Ref^{commit}").Trim()
    }
    if ($current -ne $target) {
        Write-Host "checking out $Ref in $Up (from $current)"
        git -C $Up checkout --quiet $target
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
}

# --- provenance gate: refuse to build from anything but the pinned commit ----
$built = (git -C $Up rev-parse HEAD).Trim()
if ($built -ne $UpstreamSha) {
    Write-Error "ERROR: upstream checkout $built is not the pinned commit $UpstreamSha (tag $Ref may have moved; verify the new commit and update UPSTREAM_SHA here, in build-sidecar.sh, and in ci.yml)"
    exit 1
}
Write-Host "upstream provenance OK: $built"

# --- overlay: module sources + settings patch (idempotent) --------------------
$sidecarDest = Join-Path $Up "sidecar"
if (Test-Path $sidecarDest) { Remove-Item -Recurse -Force $sidecarDest }
Copy-Item -Recurse (Join-Path $Overlay "sidecar") $sidecarDest

$Settings = Join-Path $Up "settings.gradle.kts"
$s = Get-Content -Raw $Settings
if ($s -notmatch 'include\(":sidecar"\)') {
    $s = $s.Replace('include(":sharedUi")', "include(`":sharedUi`")`ninclude(`":sidecar`")")
}
if ($s -notmatch 'mavenLocal\(\)') {
    $s = $s.Replace("    repositories {`n        google()", "    repositories {`n        // Local Maven holds artifacts JitPack's transfer keeps truncating`n        // (innertubex-desktop); populated below by this script.`n        mavenLocal()`n        google()")
}
[IO.File]::WriteAllText($Settings, $s)

# JitPack's transfer of innertubex-desktop-v0.7.0 truncates repeatedly, so
# pre-seed ~/.m2 with retried curl fetches, each checked against a digest
# pinned in the bash script. Gradle then resolves from mavenLocal().
$M2 = Join-Path $HOME ".m2/repository/com/github/MetrolistGroup/innertubex/innertubex-desktop/v0.7.0"
New-Item -ItemType Directory -Force $M2 | Out-Null

function Fetch-Verified([string]$File, [string]$Expected) {
    $dest = Join-Path $M2 $File
    $need = $true
    if (Test-Path $dest) {
        $actual = (Get-FileHash -Algorithm SHA256 $dest).Hash.ToLower()
        $need = ($actual -ne $Expected)
    }
    if ($need) {
        if (Test-Path $dest) { Remove-Item -Force $dest }
        $url = "https://jitpack.io/com/github/MetrolistGroup/innertubex/innertubex-desktop/v0.7.0/$File"
        curl.exe -sSL --retry 10 --retry-all-errors -o $dest $url
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        $actual = (Get-FileHash -Algorithm SHA256 $dest).Hash.ToLower()
        if ($actual -ne $Expected) {
            Write-Error "checksum mismatch for ${File}: expected $Expected, got $actual"
            Remove-Item -Force $dest
            exit 1
        }
    }
    # .sha1 is mavenLocal naming metadata only, never the integrity check.
    $sha1 = (Get-FileHash -Algorithm SHA1 $dest).Hash.ToLower()
    [IO.File]::WriteAllText("$dest.sha1", "$sha1`n")
}

Fetch-Verified "innertubex-desktop-v0.7.0.jar" "1b8195634a8a3ada50629f2584a35f82bdbc7041e5974f957b8c3132c435cc8f"
Fetch-Verified "innertubex-desktop-v0.7.0.pom" "c716dc9c1014335c3f048263a497b762123959d35ed57f88b5b47b6c23fcd6f1"

# --- build ---------------------------------------------------------------------
if (-not $env:JAVA_HOME) {
    Write-Error "JAVA_HOME not set (point it at a JDK 17 install)"
    exit 1
}
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA "Android\Sdk" }

Push-Location $Up
try {
    & .\gradlew.bat :sidecar:fatJar --no-daemon -q
    $gradleExit = $LASTEXITCODE
} finally { Pop-Location }
if ($gradleExit -ne 0) { exit $gradleExit }

New-Item -ItemType Directory -Force $Out | Out-Null
$Jar = Join-Path $Up "sidecar/build/libs/sidecar-all.jar"
Copy-Item -Force $Jar (Join-Path $Out "sidecar-all.jar")
Write-Host "sidecar jar -> $(Join-Path $Out 'sidecar-all.jar')"

# Bundle a trimmed jlink Java runtime next to the jar so the app runs on a
# clean Windows without system Java (8-module set verified by smoke test).
$Jlink = Join-Path $env:JAVA_HOME "bin/jlink.exe"
if (Test-Path $Jlink) {
    $Jre = Join-Path $Out "jre"
    if (Test-Path $Jre) {
        # jlink output can be read-only; clear attributes so removal succeeds.
        cmd /c "attrib -R /S /D `"$Jre`" >nul 2>&1"
        Remove-Item -Recurse -Force $Jre
    }
    & $Jlink --add-modules java.base,java.logging,java.xml,java.net.http,jdk.httpserver,jdk.unsupported,jdk.crypto.ec,jdk.dynalink --no-man-pages --no-header-files --strip-debug --compress=2 --output $Jre
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    $size = (Get-ChildItem -Recurse -File $Jre | Measure-Object Length -Sum).Sum
    Write-Host "jre -> $Jre ($( [math]::Round($size/1MB,1) ) MiB)"
} else {
    Write-Warning "jlink not found in JAVA_HOME; skipping bundled JRE"
}
$jarHash = (Get-FileHash -Algorithm SHA256 (Join-Path $Out "sidecar-all.jar")).Hash.ToLower()
$jarSize = (Get-Item (Join-Path $Out "sidecar-all.jar")).Length
Write-Host "sidecar-all.jar SHA-256: $jarHash  bytes: $jarSize"

# Supply chain: innertubex-desktop-v0.7.0 jar/pom are SHA-256-pinned above,
# and NewPipeExtractor is pinned to a commit hash in the overlay's
# build.gradle.kts. The .sha1 files written for Gradle are only mavenLocal
# naming metadata, never the integrity check.
