param(
    [string]$RepoUrl = "",
    [string]$Branch = "main",
    [string]$Message = "",
    [switch]$Push,
    [switch]$BuildOnly
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Mp3Dir = Join-Path $RootDir "mp3"
$DataDir = Join-Path $RootDir "data"
$PlaylistJsonPath = Join-Path $Mp3Dir "playlist.json"
$PlaylistJsPath = Join-Path $Mp3Dir "playlist.js"
$CatalogJsonPath = Join-Path $DataDir "catalog.json"
$CatalogJsPath = Join-Path $DataDir "catalog.js"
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
Write-Host "  Audio Player - Build Manifests" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

# Ensure mp3 folder and .nojekyll exist
if (-not (Test-Path -LiteralPath $Mp3Dir)) {
    New-Item -ItemType Directory -Path $Mp3Dir -Force | Out-Null
}
if (-not (Test-Path -LiteralPath $NoJekyllPath)) {
    [System.IO.File]::WriteAllText($NoJekyllPath, "", $utf8NoBom)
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
[System.IO.File]::WriteAllText($PlaylistJsonPath, $json + "`r`n", $utf8NoBom)
[System.IO.File]::WriteAllText($PlaylistJsPath, "window.DEFAULT_PLAYLIST = " + $json + ";`r`n", $utf8NoBom)

Write-Host "[OK] MP3 tracks scanned: $($tracks.Count)" -ForegroundColor Green
Write-Host "[OK] Generated mp3/playlist.json and mp3/playlist.js" -ForegroundColor Green

# Mirror data/catalog.json -> data/catalog.js for file:// compatibility
if (Test-Path -LiteralPath $CatalogJsonPath) {
    $catalogRaw = [System.IO.File]::ReadAllText($CatalogJsonPath, $utf8NoBom).Trim()
    if (-not [string]::IsNullOrWhiteSpace($catalogRaw)) {
        # Validate JSON structure
        $null = ConvertFrom-Json -InputObject $catalogRaw
        [System.IO.File]::WriteAllText($CatalogJsPath, "window.MEDIA_CATALOG = " + $catalogRaw + ";`r`n", $utf8NoBom)
        Write-Host "[OK] Synced data/catalog.js from data/catalog.json" -ForegroundColor Green
    }
}

# Bump ?v= cache-busting query strings in index.html
$IndexHtmlPath = Join-Path $RootDir "index.html"
if (Test-Path -LiteralPath $IndexHtmlPath) {
    $ver = (Get-Date).ToUniversalTime().ToString("yyyyMMddHHmmss")
    $htmlRaw = [System.IO.File]::ReadAllText($IndexHtmlPath, $utf8NoBom)
    $assets = @("style.css", "data/catalog.js", "mp3/playlist.js", "app.js")
    $updatedHtml = $htmlRaw
    foreach ($asset in $assets) {
        $escaped = [regex]::Escape($asset)
        $pattern = "$escaped(\?v=[^""']*)?"
        $updatedHtml = [regex]::Replace($updatedHtml, $pattern, "$asset`?v=$ver")
    }
    if ($updatedHtml -ne $htmlRaw) {
        [System.IO.File]::WriteAllText($IndexHtmlPath, $updatedHtml, $utf8NoBom)
        Write-Host "[OK] Updated cache-busting asset versions (?v=$ver) in index.html" -ForegroundColor Green
    }
}

if ($BuildOnly -or (-not $Push)) {
    Write-Host ""
    Write-Host "[DONE] Ready to commit & push via Antigravity Source Control." -ForegroundColor Cyan
    exit 0
}

# Optional CLI push mode (-Push)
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
            $RepoUrl = Read-Host "GitHub Repository URL (leave blank to skip push)"
        }
        if ([string]::IsNullOrWhiteSpace($RepoUrl)) {
            Write-Host "[INFO] Push skipped (no repository URL provided)." -ForegroundColor Yellow
            exit 0
        }
        $originUrl = $RepoUrl.Trim()
        & $gitExe remote add origin $originUrl
        if ($LASTEXITCODE -ne 0) { throw "Failed to add remote 'origin'." }
    }

    & $gitExe add -A
    if ($LASTEXITCODE -ne 0) { throw "git add failed." }

    $statusLines = @(& $gitExe status --porcelain)
    if ($statusLines.Count -gt 0) {
        if ([string]::IsNullOrWhiteSpace($Message)) {
            $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm"
            $Message = "Update media ($($tracks.Count) mp3) - $timestamp"
        }
        & $gitExe commit -m $Message
        if ($LASTEXITCODE -ne 0) { throw "git commit failed." }
    }

    & $gitExe push -u origin $Branch
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[ERROR] Push failed. Check remote URL, branch state, or credentials." -ForegroundColor Red
        exit 1
    }

    Write-Host "[OK] Published successfully to GitHub!" -ForegroundColor Green
    $pagesUrl = Get-GitHubPagesUrl -Url $originUrl
    if ($pagesUrl) {
        Write-Host "GitHub Pages URL: $pagesUrl" -ForegroundColor Cyan
    }
    exit 0
} finally {
    Pop-Location
}
