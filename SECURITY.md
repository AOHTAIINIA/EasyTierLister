# Security

## Reporting a vulnerability

Please report security issues privately through
[GitHub private vulnerability reporting](https://github.com/AOHTAIINIA/EasyTierLister/security/advisories/new)
(the "Report a vulnerability" button on the Security tab), not in public issues.

## How the code is checked

- Every change is scanned by GitHub CodeQL ([codeql.yml](.github/workflows/codeql.yml)).
- Release builds are made by GitHub Actions from the public source code ([build.yml](.github/workflows/build.yml)).
- Every release lists the SHA-256 of `EasyTierLister.exe`, so you can compare it with the file you downloaded:
  `Get-FileHash EasyTierLister.exe` in PowerShell.
