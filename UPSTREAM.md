# Following upstream EF Core Power Tools

This fork's code generator comes from [ErikEJ/EFCorePowerTools](https://github.com/ErikEJ/EFCorePowerTools). We merge upstream's `master` regularly, so its fixes reach efcpt-cli, while keeping what this fork needs.

Last synced upstream commit: `a9c5750` (15 Dec 2026)

The **Upstream check** workflow (`.github/workflows/upstream-check.yml`) runs every Monday. It lists the upstream commits since the commit above and fails when any of them change the engine, so a red run means there's something to bring in. To check by hand: `.github/scripts/upstream-status.sh`.

## How to sync

```bash
git remote add upstream https://github.com/ErikEJ/EFCorePowerTools   # once
git fetch upstream master
git checkout -b sync-upstream origin/master
git merge upstream/master
```

Then:

1. Resolve conflicts. Take upstream's version of their code and re-apply our changes on top. They're marked with `efcpt-cli fork` comments (see below).
2. Keep EF Core 8 and 9 working (next section). Upstream removing something we keep shows up as a deleted file or a missing `EFCore8`/`EFCore9` case.
3. Build all three engines, then run the engine tests and efcpt-cli's checks:
   ```bash
   for v in 8 9 10; do dotnet build src/Core/efcpt.$v/efcpt.$v.csproj -c Release -p:EnforceCodeStyleInBuild=false -p:TreatWarningsAsErrors=false; done
   dotnet test src/Core/NUnitTestCore/NUnitTestCore.csproj -c Release -p:EnforceCodeStyleInBuild=false -p:TreatWarningsAsErrors=false
   cd packages/efcpt-cli && npm run sync-schema && npm run typecheck && npm test
   ```
4. Update "Last synced upstream commit" above and add a line to the log at the end.
5. Merge through a pull request, not GitHub's "Sync fork" button, so CI runs. That includes the test that compares our output with the Visual Studio extension's generator. Merging publishes a release; everyone runs `efcpt --update`.

## What this fork keeps that upstream removed

Upstream dropped EF Core 8 and 9 in November 2026 (#3561, #3562, #3567, #3569). The team can't move to .NET 10 yet, so the fork keeps them. Upstream's shared code now lives in the EF Core 10 folders; the EF Core 8 and 9 projects compile that same code with their own packages:

| Project                                                          | Builds the code in                                         | Notes                                                                                      |
| ---------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `src/Core/RevEng.Core.80`, `RevEng.Core.90`                      | `src/Core/RevEng.Core.100`                                 | Own `DbContextExtensionsSqlQuery` templates and EF 8/9 packages; `CORE80`/`CORE90` defined |
| `src/Core/efcpt.8`, `efcpt.9`                                    | `src/Core/efcpt.10`                                        | The engines efcpt-cli downloads                                                            |
| `src/Nupkg/ErikEJ.EntityFrameworkCore.8.SqlServer.Dacpac`, `.9.` | `src/Nupkg/ErikEJ.EntityFrameworkCore.10.SqlServer.Dacpac` |                                                                                            |

Also kept:

- `CodeGenerationMode.EFCore8`/`EFCore9` (`src/GUI/RevEng.Shared/CodeGenerationMode.cs`), with the EF 8/9 package versions in `Providers.cs` and the EF 8/9 T4 templates (`T4Helper.cs`, `src/GUI/lib/T4_800*.zip`, `T4_900*.zip`).
- The `#if CORE80`/`CORE90` cases in `src/Core/efcpt.10/Constants.cs`.
- `DacFxStrongTypedCore.161` builds for .NET 8 as well as 10.
- `Pgvector.EntityFrameworkCore` 0.2.2 in the EF 8/9 engines, for upstream's pgvector option.

Not kept: the Visual Studio extension's EF 8/9 tools (`efpt80/90.core`, `efreveng80/90`), which efcpt-cli doesn't use.

## This fork's changes to upstream code

Search for `efcpt-cli fork` to find them. Everything else is new files.

- **Engine CLI** (`src/Core/efcpt.10`): `--list-objects` and `--json` (`ListObjectsHostedService.cs`, `Services/JsonOutput.cs`, `RevEng.Shared/Cli/CliJsonOutput.cs`), the package identity `ReesMcD.EFCorePowerTools.Engine` / `efcpt-cli-engine`, and `readmePath` in the JSON result.
- **Config** (`RevEng.Shared/Cli/Configuration/CliConfig.cs`): unknown sections such as `efcpt-cli` and the config's own `$schema` are kept when the file is rewritten.
- **SQL Server `json` columns on EF Core 8/9** (`RevEng.Core.100/PatchedSqlServerDatabaseModelFactory.cs`): scaffolded as strings with a note.
- **Stored procedures that use temp tables** (`RevEng.Core.100/Routines/Procedures/SqlServerStoredProcedureModelFactory.cs`, `Dacpac/Scaffolding/SqlServerStoredProcedureResultSetFactory.cs`): ones that return nothing are generated instead of skipped, and `SELECT ... INTO` isn't a result set.
- **Build** (`src/Directory.Build.props`): settings for the Windows Release build.

## Log

| Date        | Upstream commit | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 14 Oct 2026 | `f190200`       | First merge                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 15 Dec 2026 | `a9c5750`       | 38 commits. Upstream dropped EF Core 8/9 and moved shared code to the EF 10 folders; the EF 8/9 projects were re-created on top. Came in: procedure code fixes (nullable transactions #3572, cancellation in multi-result procedures #3573, TVP nullable warning #3585), renames applied to procedure and function result classes (#3586), SQL Server query fixes (#3576, #3582), `--no-readme` (#3551), `schemas` config option (#3559), opt-in procedure string sizes (#3549), pgvector option (#3580), Dacpac fixes (#3543, #3555), dependency updates |
