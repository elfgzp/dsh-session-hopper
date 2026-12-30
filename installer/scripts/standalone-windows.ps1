function Get-HopperNode {
    $ErrorActionPreference = 'Stop'
    $pinned = '24.22.3'
    $usable = {
        param([string]$exe, [bool]$requirePinned)
        try {
            $folder = [IO.Path]::GetDirectoryName($exe)
            $npm = Join-Path $folder 'node_modules\npm\bin\npm-cli.js'
            # The installer resolves npm.cmd but runs its JS entry via node.exe.
            if (-not [IO.File]::Exists($exe) -or
                -not [IO.File]::Exists((Join-Path $folder 'npm.cmd')) -or
                -not [IO.File]::Exists($npm)) { return $false }
            $v = & $exe --version 2>$null
            if ($LASTEXITCODE -ne 0 -or [string]$v -notmatch '^v(\d+\.\d+\.\d+)$') { return $false }
            $version = [version]$Matches[1]
            if ($requirePinned -and $version -ne [version]$pinned) { return $false }
            if (-not (($version.Major -eq 24 -and $version -ge [version]'24.22.3') -or
                $version -ge [version]'26.13.1')) { return $false }
            $npmVersion = & $exe $npm --version 2>$null
            return ($LASTEXITCODE -eq 0 -and [string]$npmVersion -match '^\d+\.\d+\.\d+')
        } catch { return $false }
    }

    $selected = $null
    foreach ($item in @(Get-Command node.exe -CommandType Application -All -ErrorAction SilentlyContinue)) {
        if (& $usable $item.Path $false) {
            $selected = $item.Path
            break
        }
    }
    if (-not $selected) {
        $machine = $env:PROCESSOR_ARCHITEW6432
        if (-not $machine) { $machine = $env:PROCESSOR_ARCHITECTURE }
        switch ($machine) {
            'AMD64' { $arch = 'x64'; $sha = 'e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f' }
            'ARM64' { $arch = 'arm64'; $sha = 'b3cc74a295b39d4f273271e96f58c06dd2b35757ca12abec64c7d0598b434f14' }
            default { throw 'Portable Node.js requires Windows x64 or ARM64.' }
        }
        $base = $env:LOCALAPPDATA
        if (-not $base) { $base = [Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData) }
        if (-not $base -or -not [IO.Path]::IsPathRooted($base)) { throw 'LocalAppData is unavailable.' }
        $root = Join-Path $base 'DSH-Session-Hopper-Runtimes'
        $name = "node-v$pinned-win-$arch"
        $target = Join-Path $root $name
        $selected = Join-Path $target 'node.exe'
        [void][IO.Directory]::CreateDirectory($root)
        if ([IO.File]::GetAttributes($root) -band [IO.FileAttributes]::ReparsePoint) {
            throw 'The Hopper runtime directory must not be a link.'
        }
        # Check the portable layout without starting a process in the staging
        # directory. Windows can retain image handles after a process exits.
        $portableFiles = {
            param([string]$folder)
            try {
                foreach ($path in @($folder, "$folder\node_modules", "$folder\node_modules\npm", "$folder\node_modules\npm\bin")) {
                    if (-not [IO.Directory]::Exists($path) -or
                        ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint)) { return $false }
                }
                foreach ($path in @("$folder\node.exe", "$folder\npm.cmd", "$folder\node_modules\npm\bin\npm-cli.js")) {
                    if (-not [IO.File]::Exists($path) -or
                        ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint)) { return $false }
                }
                return $true
            } catch { return $false }
        }
        if (-not [IO.Directory]::Exists($target)) {
            if ($sha -notmatch '^[a-fA-F0-9]{64}$') { throw 'Missing Node.js archive checksum.' }
            $stage = Join-Path $root ([guid]::NewGuid().ToString('N'))
            [void][IO.Directory]::CreateDirectory($stage)
            try {
                $zip = Join-Path $stage "$name.zip"
                $url = "https://nodejs.org/dist/v$pinned/$name.zip"
                $ProgressPreference = 'SilentlyContinue'
                Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $zip -MaximumRedirection 0 -TimeoutSec 240
                if ((Get-FileHash -Algorithm SHA256 -LiteralPath $zip).Hash -ne $sha) {
                    throw 'Node.js archive SHA-256 mismatch.'
                }
                Add-Type -AssemblyName System.IO.Compression.FileSystem
                [IO.Compression.ZipFile]::ExtractToDirectory($zip, $stage)
                $candidate = Join-Path $stage $name
                if (-not (& $portableFiles $candidate)) {
                    throw 'The downloaded Node.js or npm failed verification.'
                }
                # Publish by rename only. Retry transient file locks, never
                # overwrite a concurrent install. Both paths are verified below.
                $delays = @(150, 300, 600, 1200, 1500, 1500, 1500)
                for ($attempt = 0; $attempt -le $delays.Count; $attempt++) {
                    try {
                        [IO.Directory]::Move($candidate, $target)
                        break
                    } catch {
                        $cause = $_.Exception.GetBaseException()
                        if ($cause -isnot [UnauthorizedAccessException] -and $cause -isnot [IO.IOException]) { throw }
                        if ([IO.Directory]::Exists($target)) { break }
                        if ($attempt -eq $delays.Count -or [IO.File]::Exists($target)) { throw }
                        Start-Sleep -Milliseconds $delays[$attempt]
                    }
                }
            } finally {
                Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
            }
        }
        if (-not (& $portableFiles $target) -or
            -not (& $usable $selected $true)) {
            throw 'Existing Hopper Node.js runtime is unusable. Its files have been preserved.'
        }
    }
    $bin = [IO.Path]::GetDirectoryName($selected)
    if (($env:Path -split ';', 2)[0] -ne $bin) { $env:Path = "$bin;$env:Path" }
    return $selected
}
