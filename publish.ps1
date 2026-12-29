param(
    [string]$RepoUrl = "",
    [string]$Branch = "main",
    [string]$Message = "",
    [switch]$BuildOnly
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Mp3Dir = Join-Path $RootDir "mp3"
$PlaylistJsonPath = Join-Path $Mp3Dir "playlist.json"
$PlaylistJsPath = Join-Path $Mp3Dir "playlist.js"
$NoJekyllPath = Join-Path $RootDir ".nojekyll"

$AllowedExtensions = @(".mp3", ".wav", ".ogg", ".m4a", ".flac", ".aac", ".opus")
$WarnSizeBytes = 50MB
$MaxSizeBytes = 100MB

function Find-GitExe {
    $cmd = Get-Command git -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source) {
        return $cmd.Source
    }
    $candidates = @(
        "C:\Program Files\Git\cmd\git.exe",
        "C:\Program Files (x86)\Git\cmd\git.exe",
        (Join-Path $env:LOCALAPPDATA "Programs\Git\cmd\git.exe")
    )
    foreach ($path in $candidates) {
        if ($path -and (Test-Path -LiteralPath $path)) {
            return $path
        }
    }
    return $null
}

function Encode-RelativePath {
    param([string]$RelPath)
    $normalized = $RelPath.Replace("\", "/")
    $segments = $normalized.Split("/")
    $encoded = New-Object System.Collections.ArrayList
    foreach ($seg in $segments) {
        [void]$encoded.Add([System.Uri]::EscapeDataString($seg))
    }
    return ($encoded.ToArray() -join "/")
}

function Parse-TrackMeta {
    param(
        [string]$BaseName,
        [string]$FolderName
    )
    $sepIdx = $BaseName.IndexOf(" - ")
    if ($sepIdx -gt 0) {
        $artist = $BaseName.Substring(0, $sepIdx).Trim()
        $title = $BaseName.Substring($sepIdx + 3).Trim()
        if ([string]::IsNullOrWhiteSpace($title)) {
            $title = $BaseName.Trim()
        }
        return @{
            artist = $artist
            title  = $title
        }
    }
    $fallbackArtist = ""
    if (-not [string]::IsNullOrWhiteSpace($FolderName)) {
        $parts = $FolderName.Replace("\", "/").Split("/")
        $fallbackArtist = $parts[$parts.Length - 1]
    }
    return @{
        artist = $fallbackArtist
        title  = $BaseName.Trim()
    }
}

function Get-GitHubPagesUrl {
    param([string]$Url)
    if ([string]::IsNullOrWhiteSpace($Url)) { return $null }
    $trimmed = $Url.Trim()
    if ($trimmed -match '^https?://github\.com/([^/]+)/([^/]+?)(?:\.git)?/?$') {
        $owner = $Matches[1]
        $repo = $Matches[2]
        if ($repo -ieq "$owner.github.io") {
            return "https://$owner.github.io/"
        }
        return "https://$owner.github.io/$repo/"
    }
    if ($trimmed -match '^git@github\.com:([^/]+)/([^/]+?)(?:\.git)?$') {
        $owner = $Matches[1]
        $repo = $Matches[2]
        if ($repo -ieq "$owner.github.io") {
            return "https://$owner.github.io/"
        }
        return "https://$owner.github.io/$repo/"
    }
    return $null
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  MP3 Web Player - Build & Publish" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

# Ensure mp3 folder and .nojekyll exist
if (-not (Test-Path -LiteralPath $Mp3Dir)) {
    New-Item -ItemType Directory -Path $Mp3Dir -Force | Out-Null
}
if (-not (Test-Path -LiteralPath $NoJekyllPath)) {
    $utf8NoBomInit = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($NoJekyllPath, "", $utf8NoBomInit)
}

# Scan audio files recursively in mp3/
$mp3RootResolved = (Resolve-Path -LiteralPath $Mp3Dir).Path.TrimEnd("\")
$allFiles = @(Get-ChildItem -LiteralPath $Mp3Dir -Recurse -File | Where-Object {
    $ext = $_.Extension.ToLowerInvariant()
    $AllowedExtensions -contains $ext
})

# Build relative path list and sort
$fileRecords = New-Object System.Collections.ArrayList
foreach ($f in $allFiles) {
    $relFromMp3 = $f.FullName.Substring($mp3RootResolved.Length).TrimStart("\").Replace("\", "/")
    [void]$fileRecords.Add([pscustomobject]@{
        FileInfo   = $f
        RelFromMp3 = $relFromMp3
    })
}
$sortedRecords = @($fileRecords | Sort-Object -Property RelFromMp3)

# Validate file sizes and build tracks list
$tracks = New-Object System.Collections.ArrayList
$oversizedFiles = New-Object System.Collections.ArrayList

foreach ($rec in $sortedRecords) {
    $f = $rec.FileInfo
    $relFromMp3 = $rec.RelFromMp3
    $sizeMB = [Math]::Round($f.Length / 1MB, 2)

    if ($f.Length -gt $MaxSizeBytes) {
        [void]$oversizedFiles.Add("$relFromMp3 ($sizeMB MB)")
    } elseif ($f.Length -gt $WarnSizeBytes) {
        Write-Warning "Large file (> 50 MB): $relFromMp3 ($sizeMB MB)"
    }

    $relFromRoot = "mp3/" + $relFromMp3
    $encodedFile = Encode-RelativePath -RelPath $relFromRoot

    $folder = ""
    $lastSlash = $relFromMp3.LastIndexOf("/")
    if ($lastSlash -ge 0) {
        $folder = $relFromMp3.Substring(0, $lastSlash)
    }

    $meta = Parse-TrackMeta -BaseName $f.BaseName -FolderName $folder

    $trackObj = [ordered]@{
        title  = $meta.title
        artist = $meta.artist
        folder = $folder
        file   = $encodedFile
    }
    [void]$tracks.Add($trackObj)
}

if ($oversizedFiles.Count -gt 0) {
    Write-Host ""
    Write-Host "[ERROR] The following files exceed GitHub's 100 MB per-file limit:" -ForegroundColor Red
    foreach ($item in $oversizedFiles) {
        Write-Host "  - $item" -ForegroundColor Red
    }
    Write-Host "Please remove, compress, or split these files before publishing." -ForegroundColor Yellow
    exit 1
}

$manifest = [ordered]@{
    updatedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    count     = $tracks.Count
    tracks    = $tracks.ToArray()
}

$json = ConvertTo-Json -InputObject $manifest -Depth 5
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($PlaylistJsonPath, $json + "`r`n", $utf8NoBom)
[System.IO.File]::WriteAllText($PlaylistJsPath, "window.DEFAULT_PLAYLIST = " + $json + ";`r`n", $utf8NoBom)

Write-Host "[OK] Found $($tracks.Count) audio track(s) in mp3/." -ForegroundColor Green
Write-Host "[OK] Generated mp3/playlist.json and mp3/playlist.js" -ForegroundColor Green

if ($BuildOnly) {
    Write-Host "[DONE] BuildOnly mode finished." -ForegroundColor Cyan
    exit 0
}

# Publish to GitHub
$gitExe = Find-GitExe
if (-not $gitExe) {
    Write-Host "[ERROR] Git executable not found. Please install Git for Windows or add it to PATH." -ForegroundColor Red
    exit 1
}

Push-Location -LiteralPath $RootDir
try {
    $gitDir = Join-Path $RootDir ".git"
    if (-not (Test-Path -LiteralPath $gitDir)) {
        Write-Host "[INFO] Initializing Git repository on branch '$Branch'..." -ForegroundColor Cyan
        & $gitExe init
        if ($LASTEXITCODE -ne 0) { throw "git init failed." }
        & $gitExe checkout -B $Branch
        if ($LASTEXITCODE -ne 0) { throw "git checkout -B $Branch failed." }
    }

    & $gitExe config core.quotepath false | Out-Null

    $originUrl = ""
    try {
        $rawOrigin = & $gitExe remote get-url origin 2>$null
        if ($LASTEXITCODE -eq 0 -and $rawOrigin) {
            $originUrl = ($rawOrigin | Select-Object -First 1).Trim()
        }
    } catch {
        $originUrl = ""
    }

    if ([string]::IsNullOrWhiteSpace($originUrl)) {
        if ([string]::IsNullOrWhiteSpace($RepoUrl)) {
            Write-Host ""
            Write-Host "No Git remote 'origin' is configured yet." -ForegroundColor Yellow
            Write-Host "Create an empty repository on GitHub first, then paste its URL below." -ForegroundColor Yellow
            Write-Host "Example: https://github.com/YOUR_USERNAME/YOUR_REPO.git" -ForegroundColor DarkGray
            $RepoUrl = Read-Host "GitHub Repository URL (leave blank to skip push)"
        }
        if ([string]::IsNullOrWhiteSpace($RepoUrl)) {
            Write-Host ""
            Write-Host "[INFO] Playlist files were built, but push was skipped because no repository URL was provided." -ForegroundColor Yellow
            Write-Host "Re-run publish.bat (or .\publish.ps1 -RepoUrl <URL>) when your GitHub repo is ready." -ForegroundColor Yellow
            exit 0
        }
        $originUrl = $RepoUrl.Trim()
        & $gitExe remote add origin $originUrl
        if ($LASTEXITCODE -ne 0) { throw "Failed to add remote 'origin'." }
        Write-Host "[OK] Added remote 'origin': $originUrl" -ForegroundColor Green
    } else {
        Write-Host "[INFO] Using remote 'origin': $originUrl" -ForegroundColor DarkGray
    }

    Write-Host "[INFO] Staging files..." -ForegroundColor Cyan
    & $gitExe add -A
    if ($LASTEXITCODE -ne 0) { throw "git add failed." }

    $statusLines = @(& $gitExe status --porcelain)
    if ($statusLines.Count -gt 0) {
        if ([string]::IsNullOrWhiteSpace($Message)) {
            $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm"
            $Message = "Update playlist ($($tracks.Count) tracks) - $timestamp"
        }
        Write-Host "[INFO] Committing: $Message" -ForegroundColor Cyan
        & $gitExe commit -m $Message
        if ($LASTEXITCODE -ne 0) { throw "git commit failed." }
    } else {
        Write-Host "[INFO] No new changes to commit." -ForegroundColor DarkGray
    }

    Write-Host "[INFO] Pushing to origin/$Branch..." -ForegroundColor Cyan
    & $gitExe push -u origin $Branch
    if ($LASTEXITCODE -ne 0) {
        Write-Host ""
        Write-Host "[ERROR] Push failed. Common fixes:" -ForegroundColor Red
        Write-Host "  1. If the remote repo already has commits (e.g. README), run:" -ForegroundColor Yellow
        Write-Host "     git pull --rebase origin $Branch" -ForegroundColor White
        Write-Host "     then run publish.bat again." -ForegroundColor Yellow
        Write-Host "  2. Check your GitHub login / Personal Access Token / SSH key." -ForegroundColor Yellow
        Write-Host "  3. Verify the remote URL is correct: $originUrl" -ForegroundColor Yellow
        exit 1
    }

    Write-Host ""
    Write-Host "[OK] Published successfully to GitHub!" -ForegroundColor Green
    $pagesUrl = Get-GitHubPagesUrl -Url $originUrl
    if ($pagesUrl) {
        Write-Host "GitHub Pages URL : $pagesUrl" -ForegroundColor Cyan
    }
    Write-Host "Enable Pages     : Repo Settings -> Pages -> Deploy from a branch -> $Branch / (root)" -ForegroundColor DarkGray
    exit 0
} finally {
    Pop-Location
}
