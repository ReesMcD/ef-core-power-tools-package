using System;
using System.IO;
using CommandLine;

namespace ErikEJ.EFCorePowerTools;

#pragma warning disable CA1812 // Avoid uninstantiated internal classes
internal sealed class ScaffoldOptions
{
    [Value(
        0,
        MetaName = "connection",
        HelpText = "ADO.NET connection string for the source database (or .dacpac path)",
        Required = true)]
    public required string ConnectionString { get; set; }

    [Value(
        1,
        MetaName = "provider",
        HelpText = "Name of EF Core provider, or use an abbreviation (mssql, postgres, sqlite, oracle, mysql, firebird, snowflake). May not be required, as an attempt is made to resolve the provider from the connection string.")]
    public string? Provider { get; set; }

    [Option('o', "output", HelpText = "Root output folder, defaults to current directory")]
    public string? Output { get; set; }

    [Option(
        'i',
        "input",
        HelpText = $"Full pathname to the {Constants.ConfigFileName} file, default is '{Constants.ConfigFileName}' in currrent directory")]
    public FileInfo? ConfigFile { get; set; }

    [Option(
        'r',
        "renamer",
        HelpText = $"Full pathname to the {Constants.RenamingFileName} file, default is '{Constants.RenamingFileName}' in currrent directory")]
    public FileInfo? RenamingFile { get; set; }

    [Option(
       'v',
       "verbose",
       HelpText = $"Provide more detailed output")]
    public bool Verbose { get; set; }

    [Option(
       "list-objects",
       HelpText = "Only list the tables, views, stored procedures and functions found in the database. No code is generated and the config file is not changed")]
    public bool ListObjects { get; set; }

    [Option(
       "json",
       HelpText = "Write a single JSON result document to stdout (other output goes to stderr), for use by other tools")]
    public bool Json { get; set; }

    [Option(
       "no-readme",
       HelpText = "Do not generate the efcpt-readme.md file")]
    public bool NoReadme { get; set; }

    public bool IsDacpac => ConnectionString.EndsWith(".dacpac", StringComparison.OrdinalIgnoreCase);
}
#pragma warning restore CA1812 // Avoid uninstantiated internal classes