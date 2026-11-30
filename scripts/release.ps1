#Requires -Version 7.0
<#
.SYNOPSIS
    Pushes a new version tag to run the Windows release workflow.

.PARAMETER Version
    Sets an explicit version, e.g. 1.2.0. A leading "v" is accepted.

.PARAMETER Bump
    Increments the major, minor, or patch version. Without -Version or -Bump,
    uses the version already in package.json.

.PARAMETER DryRun
    Shows what would be committed and pushed.
#>
[CmdletBinding()]
param(
    [string]$Version,
    [ValidateSet('patch', 'minor', 'major')]
    [string]$Bump,
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'common.ps1')

$repoRoot = Get-RepoRoot
$previousEncoding = Set-Utf8Console
Push-Location $repoRoot

try {
    if ($Version -and $Bump) {
        throw 'Use -Version or -Bump, but not both.'
    }

    Assert-Command -Name 'git' -Hint 'Install Git: https://git-scm.com/downloads'
    $branch = (Invoke-Git -Arguments @('branch', '--show-current') -Silent).Lines -join ''
    if (-not $branch) {
        throw 'Switch to a branch before starting a release.'
    }

    $dirty = (Invoke-Git -Arguments @('status', '--porcelain') -Silent).Lines
    if ($dirty.Count -gt 0) {
        if (-not $DryRun) { throw 'Commit or stash local changes before starting a release.' }
        Write-Warn 'Commit or stash local changes before starting a release.'
    }

    $package = Get-PackageJson -RepoRoot $repoRoot
    $currentVersion = $package.version
    $versionPattern = '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\z'
    $newVersion = $currentVersion
    if ($Version) {
        $newVersion = $Version -creplace '^v', ''
    }
    elseif ($Bump) {
        if ($currentVersion -notmatch $versionPattern) {
            throw "Current version '$currentVersion' is not in X.Y.Z format. Pass -Version explicitly."
        }
        $major, $minor, $patch = $currentVersion.Split('.')
        switch ($Bump) {
            'major' { $newVersion = "$([int]$major + 1).0.0" }
            'minor' { $newVersion = "$major.$([int]$minor + 1).0" }
            'patch' { $newVersion = "$major.$minor.$([int]$patch + 1)" }
        }
    }
    if ($newVersion -notmatch $versionPattern) {
        throw "Invalid version '$newVersion'. Use X.Y.Z."
    }

    $tag = "v$newVersion"
    $tagRef = "refs/tags/$tag"
    $branchRef = "HEAD:refs/heads/$branch"
    $workflow = '.github/workflows/release-windows.yml'
    $workflowCommitted = (Invoke-Git -Arguments @('cat-file', '-e', "HEAD:$workflow") -Silent -AllowFailure).ExitCode -eq 0
    if (-not $workflowCommitted) {
        if (-not $DryRun) { throw "Commit $workflow before creating a release tag." }
        Write-Warn "Commit $workflow before creating a release tag."
    }

    $remoteTag = Invoke-Git -Arguments @('ls-remote', '--exit-code', '--refs', 'origin', $tagRef) -AllowFailure -Silent
    if ($remoteTag.ExitCode -eq 0) {
        throw "$tag already exists on origin. Choose a new version, or rerun the existing workflow in GitHub Actions."
    }
    if ($remoteTag.ExitCode -ne 2) {
        throw "Could not check $tag on origin: $($remoteTag.Lines -join [Environment]::NewLine)"
    }

    $localTag = Invoke-Git -Arguments @('rev-parse', '--verify', '--quiet', "$tagRef^{commit}") -AllowFailure -Silent
    if ($localTag.ExitCode -eq 0) {
        $head = (Invoke-Git -Arguments @('rev-parse', 'HEAD') -Silent).Lines[0]
        if ($newVersion -ne $currentVersion -or $localTag.Lines[0] -ne $head) {
            throw "$tag already exists locally and would point at a different commit. Choose a new version."
        }
    }

    if ($DryRun) {
        if ($newVersion -ne $currentVersion) {
            Write-Info "[dry-run] Update package.json and package-lock.json to $newVersion and commit the version bump."
        }
        if ($localTag.ExitCode -ne 0) {
            Write-Info "[dry-run] git tag -a $tag -m $tag"
        }
        Write-Info "[dry-run] git push --atomic origin $branchRef $tagRef"
        return
    }

    if ($newVersion -ne $currentVersion) {
        Assert-Command -Name 'npm' -Hint 'Install Node.js and npm: https://nodejs.org'
        Test-NodeVersion -RepoRoot $repoRoot
        Invoke-Native -FilePath 'npm' -Arguments @('version', $newVersion, '--no-git-tag-version') | Out-Null
        Invoke-Git -Arguments @('commit', '-m', "chore: release $newVersion", '--', 'package.json', 'package-lock.json') | Out-Null
    }
    if ($localTag.ExitCode -ne 0) {
        Invoke-Git -Arguments @('tag', '-a', $tag, '-m', $tag) | Out-Null
    }

    $target = Get-PublishTarget -PackageJson $package
    Invoke-Git -Arguments @('push', '--atomic', 'origin', $branchRef, $tagRef) | Out-Null
    Write-Ok "Tag $tag pushed. GitHub Actions will build and publish the Windows release."
    Write-Info "https://github.com/$($target.Owner)/$($target.Repo)/actions/workflows/release-windows.yml"
}
catch {
    Write-Host "FAILED: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
finally {
    Pop-Location
    Restore-ConsoleEncoding -Encoding $previousEncoding
}
