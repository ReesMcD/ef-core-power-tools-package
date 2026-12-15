using System.Collections.Generic;
using ErikEJ.EntityFrameworkCore.SqlServer.Scaffolding;
using Xunit;

namespace UnitTests
{
    // efcpt-cli fork: deciding that a procedure SQL Server couldn't describe (temp tables) returns no rows
    public class ProcedureReturnsNoRowsTests
    {
        private static readonly Dictionary<string, string> Procedures = new()
        {
            ["deal.usp_Derive"] = @"
CREATE PROCEDURE deal.usp_Derive @DealIDs NVARCHAR(MAX) AS
BEGIN
    SELECT TRY_CAST(value AS INT) AS DealID INTO #ids FROM STRING_SPLIT(@DealIDs, ',');
    CREATE TABLE #p (DealID INT, Total DECIMAL(18, 2));
    INSERT #p (DealID, Total) SELECT i.DealID, 0 FROM #ids i;
    UPDATE d SET d.Total = p.Total FROM deal.Deal d JOIN #p p ON p.DealID = d.DealID;
END",
            ["deal.usp_Tags"] = @"
CREATE PROCEDURE deal.usp_Tags @DealIDs NVARCHAR(MAX) AS
BEGIN
    DECLARE @id INT;
    DECLARE c CURSOR FOR SELECT DealID FROM deal.Deal;
    OPEN c;
    FETCH NEXT FROM c INTO @id;
    CLOSE c;
    DEALLOCATE c;
    DELETE FROM deal.DealTag OUTPUT deleted.DealID INTO #removed WHERE DealID = @id;
    EXEC deal.usp_Tags @DealIDs = @DealIDs; -- calls itself
END",
            ["deal.usp_Report"] = @"
CREATE PROCEDURE deal.usp_Report AS
BEGIN
    SELECT DealID INTO #r FROM deal.Deal;
    SELECT DealID FROM #r;
END",
        };

        private static string Lookup(string schema, string name)
            => Procedures.TryGetValue($"{schema}.{name}", out var definition) ? definition : null;

        [Fact]
        public void ProcedureThatOnlyCallsProceduresReturningNothingReturnsNoRows()
        {
            const string definition = @"
CREATE PROCEDURE [deal].[usp_RecalculateDealsAfterSave] @DealIDs NVARCHAR(MAX) AS
BEGIN
    SET NOCOUNT ON;
    EXEC [deal].[usp_Derive] @DealIDs = @DealIDs;
    DECLARE @PlayerDealIDs NVARCHAR(MAX);
    SELECT @PlayerDealIDs = STRING_AGG(CAST(d.DealID AS NVARCHAR(MAX)), ',')
    FROM [deal].[Deal] AS d
    WHERE d.DealID IN (SELECT TRY_CAST(value AS INT) FROM STRING_SPLIT(@DealIDs, ','));
    IF @PlayerDealIDs IS NOT NULL
    BEGIN
        EXEC [deal].[usp_Tags] @DealIDs = @PlayerDealIDs;
    END
END";

            Assert.True(SqlServerStoredProcedureResultSetFactory.ReturnsNoRows(definition, Lookup));
        }

        [Fact]
        public void SelectIntoATempTableIsNotAResultSet()
        {
            // Rows go into #ids and #p; the procedure itself returns nothing
            Assert.Empty(SqlServerStoredProcedureResultSetFactory.CreateFromDefinition(Procedures["deal.usp_Derive"], singleResult: false));
        }

        [Theory]
        [InlineData("CREATE PROCEDURE p AS SELECT 1 AS One")]
        [InlineData("CREATE PROCEDURE p AS WITH x AS (SELECT 1 AS One) SELECT One FROM x")]
        [InlineData("CREATE PROCEDURE p AS DELETE FROM deal.DealTag OUTPUT deleted.DealID")]
        [InlineData("CREATE PROCEDURE p AS DECLARE c CURSOR FOR SELECT 1; OPEN c; FETCH NEXT FROM c")]
        [InlineData("CREATE PROCEDURE p AS EXEC deal.usp_Report")]
        [InlineData("CREATE PROCEDURE p AS EXEC deal.usp_Unknown")]
        [InlineData("CREATE PROCEDURE p AS EXEC OtherDb.dbo.usp_Something")]
        [InlineData("CREATE PROCEDURE p AS DECLARE @sql NVARCHAR(100) = N'SELECT 1'; EXEC (@sql)")]
        [InlineData("CREATE PROCEDURE p AS EXEC sp_executesql N'SELECT 1'")]
        [InlineData("CREATE PROCEDURE p AS SELEC broken")]
        public void AnythingThatMayReturnRowsCounts(string definition)
        {
            Assert.False(SqlServerStoredProcedureResultSetFactory.ReturnsNoRows(definition, Lookup));
        }
    }
}
