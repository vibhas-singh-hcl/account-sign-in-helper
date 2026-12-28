param([switch]$ReviewOnly)

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$settings = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'release-settings.json') -Raw | ConvertFrom-Json
$manifest = Get-Content -LiteralPath (Join-Path $root 'manifest.json') -Raw | ConvertFrom-Json
$messages = Get-Content -LiteralPath (Join-Path $root '_locales\en\messages.json') -Raw | ConvertFrom-Json

if ($manifest.manifest_version -ne 3) { throw 'Manifest V3 is required.' }
if ($messages.extDesc.message.Length -gt 132) { throw 'Manifest description exceeds 132 characters.' }
if ($manifest.version -notmatch '^\d+(\.\d+){0,3}$') { throw 'Invalid Chrome extension version.' }

$files = @(
    'manifest.json', 'background.mjs', 'account-picker.js',
    'core\preferences.mjs', 'core\rules.mjs', 'core\discovery.mjs',
    'popup.html', 'popup.mjs', 'privacy.html', 'css\popup.css', 'css\privacy.css',
    '_locales\en\messages.json',
    'icons\icon_16.png', 'icons\icon_32.png', 'icons\icon_48.png', 'icons\icon_128.png'
)
foreach ($notice in @('LICENSE.txt', 'THIRD-PARTY-NOTICES.txt')) {
    if (Test-Path -LiteralPath (Join-Path $root $notice)) { $files += $notice }
}
$resources = @(
    $manifest.background.service_worker, $manifest.action.default_popup
) + @($manifest.content_scripts | ForEach-Object { $_.js }) +
    @($manifest.icons.PSObject.Properties.Value) +
    @($manifest.action.default_icon.PSObject.Properties.Value)
foreach ($resource in $resources) {
    if (($resource -replace '/', '\') -notin $files) {
        throw "Manifest resource is not in the package allowlist: $resource"
    }
}
foreach ($file in $files) {
    if (-not (Test-Path -LiteralPath (Join-Path $root $file) -PathType Leaf)) {
        throw "Missing runtime file: $file"
    }
}
foreach ($file in @('background.mjs', 'account-picker.js', 'popup.mjs', 'core\preferences.mjs', 'core\rules.mjs', 'core\discovery.mjs')) {
    & node --check (Join-Path $root $file)
    if ($LASTEXITCODE -ne 0) { throw "JavaScript syntax check failed: $file" }
}

if (-not $ReviewOnly) {
    if ($settings.sourceRightsVerified -ne $true -or [string]::IsNullOrWhiteSpace($settings.sourceRightsEvidence)) {
        throw 'Public build blocked: source rights are unverified. Complete LICENSING-REVIEW.txt.'
    }
    if (-not (Test-Path -LiteralPath (Join-Path $root 'LICENSE.txt') -PathType Leaf)) {
        throw 'Public build blocked: add the legally approved LICENSE.txt and all required notices.'
    }
    $policy = $null
    if (-not [Uri]::TryCreate($settings.privacyPolicyUrl, [UriKind]::Absolute, [ref]$policy) -or
        $policy.Scheme -ne 'https' -or $policy.IsLoopback) {
        throw 'Public build blocked: configure the publicly hosted HTTPS privacy policy URL.'
    }
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$output = Join-Path $PSScriptRoot 'output'
[IO.Directory]::CreateDirectory($output) | Out-Null
$staging = Join-Path $output ('.stage-' + [Guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($staging) | Out-Null
$suffix = if ($ReviewOnly) { '-REVIEW-ONLY' } else { '' }
$target = Join-Path $output ("account-sign-in-helper-$($manifest.version)$suffix.zip")
$temporaryZip = Join-Path $output ([Guid]::NewGuid().ToString('N') + '.zip')
try {
    foreach ($file in $files) {
        $destination = Join-Path $staging $file
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($destination)) | Out-Null
        Copy-Item -LiteralPath (Join-Path $root $file) -Destination $destination
    }
    if ($ReviewOnly) {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'LICENSING-REVIEW.txt') -Destination (Join-Path $staging 'REVIEW-ONLY.txt')
    }
    [IO.Compression.ZipFile]::CreateFromDirectory($staging, $temporaryZip)
    $archive = [IO.Compression.ZipFile]::OpenRead($temporaryZip)
    try {
        if ($null -eq $archive.GetEntry('manifest.json')) { throw 'Package manifest is not at ZIP root.' }
        if ($archive.Entries.Count -ne ($files.Count + [int][bool]$ReviewOnly)) { throw 'Unexpected ZIP contents.' }
    } finally { $archive.Dispose() }
    Move-Item -LiteralPath $temporaryZip -Destination $target -Force
    if ($ReviewOnly) { Write-Warning 'PRIVATE REVIEW ONLY: public-release clearance is incomplete; do not publish this ZIP.' }
    Write-Output $target
} finally {
    Remove-Item -LiteralPath $staging -Recurse -Force
    if (Test-Path -LiteralPath $temporaryZip) { Remove-Item -LiteralPath $temporaryZip }
}
