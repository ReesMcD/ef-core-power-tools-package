using System;
using System.Collections.Generic;
using System.Diagnostics.CodeAnalysis;
using System.IO;
using System.Linq;
using Microsoft.SqlServer.TransactSql.ScriptDom;
using RevEng.Core.Abstractions.Metadata;
using SqlSharpener;
using SqlSharpener.Model;

namespace ErikEJ.EntityFrameworkCore.SqlServer.Scaffolding
{
    /// <summary>
    /// Creates stored procedure result-set metadata by parsing SQL definitions and resolved select projections.
    /// </summary>
    public static class SqlServerStoredProcedureResultSetFactory
    {
        /// <summary>
        /// Parses a stored procedure definition and derives result sets from temp-table-backed <c>SELECT</c> statements.
        /// </summary>
        /// <param name="definition">The Transact-SQL stored procedure definition to parse.</param>
        /// <param name="singleResult">A value indicating whether only the first discovered result set should be returned.</param>
        /// <returns>The discovered result sets and their scaffoldable columns.</returns>
        [SuppressMessage("Design", "CA1002:Do not expose generic lists", Justification = "Existing routine metadata APIs use List-based result sets.")]
        public static List<List<ModuleResultElement>> CreateFromDefinition(string definition, bool singleResult)
        {
            if (string.IsNullOrWhiteSpace(definition))
            {
                return new List<List<ModuleResultElement>>();
            }

            var parser = new TSql160Parser(false);
            var fragment = parser.Parse(new StringReader(definition), out var errors);

            if (errors.Count > 0 || fragment == null)
            {
                return new List<List<ModuleResultElement>>();
            }

            var visitor = new ProcedureDefinitionVisitor();
            fragment.Accept(visitor);

            if (visitor.TempTableTypes.Count == 0 || visitor.Selects.Count == 0)
            {
                return new List<List<ModuleResultElement>>();
            }

            return CreateFromSelects(visitor.Selects.Select(select => new Select(select, visitor.TempTableTypes)), singleResult);
        }

        /// <summary>
        /// Whether a stored procedure definition clearly sends no rows to the client: no <c>SELECT</c> that returns
        /// rows (only <c>SELECT ... INTO</c>, variable assignments and cursor queries), no <c>OUTPUT</c> clause without
        /// <c>INTO</c>, no <c>FETCH</c> without <c>INTO</c>, and every procedure it calls with <c>EXEC</c> returns no rows
        /// either, checked the same way. Dynamic SQL, calls to other databases and procedures whose definition can't be
        /// read may return rows. Used when SQL Server can't describe the procedure, for example because it or a
        /// procedure it calls uses temp tables. (efcpt-cli fork addition.)
        /// </summary>
        /// <param name="definition">The Transact-SQL stored procedure definition to parse.</param>
        /// <param name="getDefinition">Returns the definition of a procedure called with <c>EXEC</c> (schema, name), or null.</param>
        /// <returns><see langword="true"/> only when nothing the procedure runs can return rows.</returns>
        public static bool ReturnsNoRows(string definition, Func<string, string, string> getDefinition)
        {
            ArgumentNullException.ThrowIfNull(getDefinition);
            return ReturnsNoRows(definition, getDefinition, new HashSet<string>(StringComparer.OrdinalIgnoreCase), depth: 0);
        }

        private static bool ReturnsNoRows(string definition, Func<string, string, string> getDefinition, HashSet<string> checkedProcedures, int depth)
        {
            if (string.IsNullOrWhiteSpace(definition) || depth > 10)
            {
                return false;
            }

            var parser = new TSql160Parser(false);
            var fragment = parser.Parse(new StringReader(definition), out var errors);

            if (errors.Count > 0 || fragment == null)
            {
                return false;
            }

            var visitor = new RowSourceVisitor();
            fragment.Accept(visitor);
            if (visitor.MayReturnRows)
            {
                return false;
            }

            foreach (var (schema, name) in visitor.CalledProcedures)
            {
                // Already checked (or being checked, for a procedure that calls itself)
                if (!checkedProcedures.Add($"{schema}.{name}"))
                {
                    continue;
                }

                if (!ReturnsNoRows(getDefinition(schema, name), getDefinition, checkedProcedures, depth + 1))
                {
                    return false;
                }
            }

            return true;
        }

        /// <summary>
        /// Converts resolved <see cref="Select"/> metadata into scaffoldable result-set column definitions.
        /// </summary>
        /// <param name="selects">The resolved select projections to convert.</param>
        /// <param name="singleResult">A value indicating whether only the first non-empty result set should be returned.</param>
        /// <returns>The scaffoldable result sets and their columns.</returns>
        [SuppressMessage("Design", "CA1002:Do not expose generic lists", Justification = "Existing routine metadata APIs use List-based result sets.")]
        public static List<List<ModuleResultElement>> CreateFromSelects(IEnumerable<Select> selects, bool singleResult)
        {
            var result = new List<List<ModuleResultElement>>();

            foreach (var select in selects ?? Enumerable.Empty<Select>())
            {
                var list = new List<ModuleResultElement>();
                var ordinal = 0;

                foreach (var column in select.Columns)
                {
                    if (column.DataTypes == null)
                    {
                        continue;
                    }

                    if (!column.DataTypes.TryGetValue(TypeFormat.SqlServerDbType, out var storeType)
                        || string.IsNullOrWhiteSpace(storeType))
                    {
                        continue;
                    }

                    list.Add(new ModuleResultElement
                    {
                        Name = column.Name,
                        Nullable = column.IsNullable,
                        StoreType = storeType,
                        Ordinal = ordinal++,
                        MaxLength = column.MaxLength,
                        Precision = column.Precision,
                        Scale = column.Scale,
                    });
                }

                if (list.Count > 0)
                {
                    result.Add(list);
                }

                if (singleResult && result.Count > 0)
                {
                    break;
                }
            }

            return result;
        }

        /// <summary>
        /// Looks for anything in a stored procedure definition that can send rows to the client.
        /// </summary>
        private sealed class RowSourceVisitor : TSqlFragmentVisitor
        {
            private readonly HashSet<SelectStatement> cursorQueries = new();

            public bool MayReturnRows { get; private set; }

            /// <summary>Gets the procedures called with <c>EXEC</c> (schema, name).</summary>
            public List<(string Schema, string Name)> CalledProcedures { get; } = new();

            // A parent node is visited before its children, so cursor queries are known before their SELECT is visited
            public override void Visit(CursorDefinition node)
            {
                base.Visit(node);
                if (node.Select != null)
                {
                    cursorQueries.Add(node.Select);
                }
            }

            public override void Visit(SelectStatement node)
            {
                base.Visit(node);
                if (node.Into != null || cursorQueries.Contains(node))
                {
                    return;
                }

                var assignsVariablesOnly = node.QueryExpression is QuerySpecification specification
                    && specification.SelectElements.Count > 0
                    && specification.SelectElements.All(element => element is SelectSetVariable);
                if (!assignsVariablesOnly)
                {
                    MayReturnRows = true;
                }
            }

            // OUTPUT ... INTO is an OutputIntoClause, which returns nothing
            public override void Visit(OutputClause node)
            {
                base.Visit(node);
                MayReturnRows = true;
            }

            public override void Visit(FetchCursorStatement node)
            {
                base.Visit(node);
                if (node.IntoVariables == null || node.IntoVariables.Count == 0)
                {
                    MayReturnRows = true;
                }
            }

            // EXEC of a named procedure in this database is followed; dynamic SQL or anything else may return rows
            public override void Visit(ExecuteStatement node)
            {
                base.Visit(node);
                var procedure = (node.ExecuteSpecification?.ExecutableEntity as ExecutableProcedureReference)?.ProcedureReference;
                var name = procedure?.ProcedureReference?.Name;
                if (procedure?.ProcedureVariable != null
                    || name?.BaseIdentifier == null
                    || name.ServerIdentifier != null
                    || name.DatabaseIdentifier != null)
                {
                    MayReturnRows = true;
                    return;
                }

                CalledProcedures.Add((name.SchemaIdentifier?.Value ?? "dbo", name.BaseIdentifier.Value));
            }
        }

        /// <summary>
        /// Collects temp-table column types and query specifications from a stored procedure definition.
        /// </summary>
        private sealed class ProcedureDefinitionVisitor : TSqlFragmentVisitor
        {
            public Dictionary<string, DataType> TempTableTypes { get; } = new(StringComparer.InvariantCultureIgnoreCase);

            public List<QuerySpecification> Selects { get; } = new();

            /// <summary>
             /// Maps a temp-table column definition to a SqlSharpener <see cref="DataType"/> when the type is supported.
             /// </summary>
            private static bool TryCreateDataType(ColumnDefinition column, out DataType dataType)
            {
                dataType = null;

                if (column.DataType == null)
                {
                    return false;
                }

                var storeType = GetStoreTypeName(column.DataType);
                if (string.IsNullOrWhiteSpace(storeType))
                {
                    return false;
                }

                var typeMap = DataTypeHelper.Instance.GetMap(TypeFormat.SqlServerDbType, storeType);
                if (typeMap == null)
                {
                    return false;
                }

                dataType = new DataType
                {
                    Map = typeMap,
                    Nullable = !column.Constraints.OfType<NullableConstraintDefinition>().Any(c => !c.Nullable),
                    MaxLength = GetMaxLength(column.DataType),
                    Precision = GetPrecision(column.DataType),
                    Scale = GetScale(column.DataType),
                };

                return true;
            }

            /// <summary>
            /// Normalizes ScriptDom data type references to SQL Server store type names used by the type map.
            /// </summary>
            private static string GetStoreTypeName(DataTypeReference dataType)
            {
                var typeName = dataType switch
                {
                    SqlDataTypeReference sqlDataTypeReference => sqlDataTypeReference.SqlDataTypeOption.ToString(),
                    UserDataTypeReference userDataTypeReference => userDataTypeReference.Name?.BaseIdentifier?.Value,
                    _ => null,
                };

                return typeName?.ToLowerInvariant() switch
                {
                    "sysname" => "nvarchar",
                    var name => name,
                };
            }

            /// <summary>
            /// Extracts max length from parameterized SQL type declarations, preserving <c>MAX</c> as <c>-1</c>.
            /// </summary>
            private static int GetMaxLength(DataTypeReference dataType)
            {
                if (dataType is UserDataTypeReference userDataTypeReference
                    && string.Equals(userDataTypeReference.Name?.BaseIdentifier?.Value, "sysname", StringComparison.OrdinalIgnoreCase))
                {
                    return 128;
                }

                if (dataType is not ParameterizedDataTypeReference parameterizedDataType || parameterizedDataType.Parameters.Count == 0)
                {
                    return 0;
                }

                if (parameterizedDataType.Parameters[0].LiteralType == LiteralType.Max)
                {
                    return -1;
                }

                if (parameterizedDataType.Parameters[0] is IntegerLiteral integerLiteral
                    && int.TryParse(integerLiteral.Value, out var value))
                {
                    return value;
                }

                return 0;
            }

            /// <summary>
            /// Extracts precision from parameterized SQL type declarations when present.
            /// </summary>
            private static short? GetPrecision(DataTypeReference dataType)
            {
                if (dataType is not ParameterizedDataTypeReference parameterizedDataType || parameterizedDataType.Parameters.Count == 0)
                {
                    return null;
                }

                if (parameterizedDataType.Parameters[0] is IntegerLiteral integerLiteral
                    && short.TryParse(integerLiteral.Value, out var value))
                {
                    return value;
                }

                return null;
            }

            /// <summary>
            /// Extracts scale from parameterized SQL type declarations when present.
            /// </summary>
            private static short? GetScale(DataTypeReference dataType)
            {
                if (dataType is not ParameterizedDataTypeReference parameterizedDataType || parameterizedDataType.Parameters.Count < 2)
                {
                    return null;
                }

                if (parameterizedDataType.Parameters[1] is IntegerLiteral integerLiteral
                    && short.TryParse(integerLiteral.Value, out var value))
                {
                    return value;
                }

                return null;
            }

            public override void Visit(CreateTableStatement node)
            {
                base.Visit(node);

                var tableName = node.SchemaObjectName?.BaseIdentifier?.Value;
                if (string.IsNullOrWhiteSpace(tableName) || !tableName.StartsWith("#", StringComparison.Ordinal))
                {
                    return;
                }

                foreach (var column in node.Definition.ColumnDefinitions)
                {
                    if (!TryCreateDataType(column, out var dataType))
                    {
                        continue;
                    }

                    TempTableTypes[$"{tableName}.{column.ColumnIdentifier.Value}"] = dataType;
                }
            }

            public override void Visit(SelectStatement node)
            {
                base.Visit(node);

                // SELECT ... INTO and variable assignments return no rows (efcpt-cli fork fix)
                if (node.Into != null)
                {
                    return;
                }

                if (node.QueryExpression is QuerySpecification querySpecification
                    && !querySpecification.SelectElements.All(element => element is SelectSetVariable))
                {
                    Selects.Add(querySpecification);
                }
            }
        }
    }
}
