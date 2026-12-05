using System.Globalization;
using System.IO.Compression;
using System.Security;
using System.Text;

namespace HemStore.Services
{
    /// <summary>
    /// Writes a simple .xlsx file (one sheet: title lines, a bold header row, the rows and a totals row)
    /// without any extra package. Opens in Excel, LibreOffice and Google Sheets.
    /// </summary>
    public static class ExcelWriter
    {
        public enum ColType { Text, Int, Money, Decimal, Date, DateTime }
        public record Col(string Header, ColType Type, double Width);

        // Style ids in styles.xml below.
        private const int StTitle = 1, StHead = 2, StInt = 3, StMoney = 4, StDate = 5, StDateTime = 6, StNote = 7, StTotalText = 8, StTotalInt = 9, StTotalMoney = 10, StDecimal = 11;

        public static byte[] Build(string sheetName, string title, IEnumerable<string> notes, IReadOnlyList<Col> cols, IEnumerable<object?[]> rows, object?[]? totals)
        {
            var sheet = new StringBuilder();
            sheet.Append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>")
                 .Append("<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\">");

            var noteList = notes.ToList();
            int headRow = 2 + noteList.Count + 1;   // title, notes, a blank line, then the header
            sheet.Append("<sheetViews><sheetView workbookViewId=\"0\"><pane ySplit=\"").Append(headRow).Append("\" topLeftCell=\"A").Append(headRow + 1)
                 .Append("\" activePane=\"bottomLeft\" state=\"frozen\"/></sheetView></sheetViews>");
            sheet.Append("<cols>");
            for (int i = 0; i < cols.Count; i++)
                sheet.Append("<col min=\"").Append(i + 1).Append("\" max=\"").Append(i + 1).Append("\" width=\"").Append(cols[i].Width.ToString(CultureInfo.InvariantCulture)).Append("\" customWidth=\"1\"/>");
            sheet.Append("</cols><sheetData>");

            int r = 1;
            Row(sheet, r++, new[] { Str(0, r - 1, title, StTitle) });
            foreach (var n in noteList) Row(sheet, r++, new[] { Str(0, r - 1, n, StNote) });
            r++;   // blank line
            Row(sheet, r, cols.Select((c, i) => Str(i, r, c.Header, StHead)));
            r++;
            int first = r;
            foreach (var row in rows)
            {
                int rr = r;
                Row(sheet, rr, cols.Select((c, i) => Cell(i, rr, i < row.Length ? row[i] : null, c.Type, false)));
                r++;
            }
            if (totals != null && r > first)
            {
                int rr = r;
                Row(sheet, rr, cols.Select((c, i) => i == 0 && totals[0] is string s ? Str(0, rr, s, StTotalText) : Cell(i, rr, i < totals.Length ? totals[i] : null, c.Type, true)));
            }
            sheet.Append("</sheetData>");
            if (r > headRow) sheet.Append("<autoFilter ref=\"A").Append(headRow).Append(':').Append(ColName(cols.Count - 1)).Append(r - 1).Append("\"/>");
            sheet.Append("<pageMargins left=\"0.5\" right=\"0.5\" top=\"0.6\" bottom=\"0.6\" header=\"0.3\" footer=\"0.3\"/>");
            sheet.Append("<pageSetup orientation=\"landscape\" fitToWidth=\"1\" fitToHeight=\"0\"/>");
            sheet.Append("</worksheet>");

            string safeName = new string((sheetName.Length == 0 ? "Report" : sheetName).Select(ch => "[]:*?/\\".Contains(ch) ? ' ' : ch).ToArray());
            if (safeName.Length > 31) safeName = safeName[..31];

            using var ms = new MemoryStream();
            using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, true))
            {
                Add(zip, "[Content_Types].xml",
                    "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">" +
                    "<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/>" +
                    "<Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/>" +
                    "<Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>" +
                    "<Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/></Types>");
                Add(zip, "_rels/.rels",
                    "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">" +
                    "<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>");
                Add(zip, "xl/workbook.xml",
                    "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\">" +
                    "<sheets><sheet name=\"" + Xml(safeName) + "\" sheetId=\"1\" r:id=\"rId1\"/></sheets>" +
                    (r > headRow ? "<definedNames><definedName name=\"_xlnm._FilterDatabase\" localSheetId=\"0\" hidden=\"1\">'" + Xml(safeName.Replace("'", "''")) + "'!$A$" + headRow + ":$" + ColName(cols.Count - 1) + "$" + (r - 1) + "</definedName></definedNames>" : "") +
                    "</workbook>");
                Add(zip, "xl/_rels/workbook.xml.rels",
                    "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">" +
                    "<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet1.xml\"/>" +
                    "<Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/></Relationships>");
                Add(zip, "xl/styles.xml", Styles);
                Add(zip, "xl/worksheets/sheet1.xml", sheet.ToString());
            }
            return ms.ToArray();
        }

        private const string Styles =
            "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><styleSheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">" +
            "<numFmts count=\"4\"><numFmt numFmtId=\"164\" formatCode=\"#,##0.00\"/><numFmt numFmtId=\"165\" formatCode=\"dd-mm-yyyy\"/><numFmt numFmtId=\"166\" formatCode=\"dd-mm-yyyy hh:mm\"/><numFmt numFmtId=\"167\" formatCode=\"#,##0\"/></numFmts>" +
            "<fonts count=\"4\"><font><sz val=\"11\"/><name val=\"Calibri\"/></font><font><b/><sz val=\"14\"/><color rgb=\"FF4B1D7D\"/><name val=\"Calibri\"/></font>" +
            "<font><b/><sz val=\"11\"/><color rgb=\"FFFFFFFF\"/><name val=\"Calibri\"/></font><font><b/><sz val=\"11\"/><name val=\"Calibri\"/></font></fonts>" +
            "<fills count=\"4\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill>" +
            "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FF6B2FA8\"/><bgColor indexed=\"64\"/></patternFill></fill>" +
            "<fill><patternFill patternType=\"solid\"><fgColor rgb=\"FFF0EAFF\"/><bgColor indexed=\"64\"/></patternFill></fill></fills>" +
            "<borders count=\"2\"><border><left/><right/><top/><bottom/><diagonal/></border>" +
            "<border><left style=\"thin\"><color rgb=\"FFD9D3E8\"/></left><right style=\"thin\"><color rgb=\"FFD9D3E8\"/></right><top style=\"thin\"><color rgb=\"FFD9D3E8\"/></top><bottom style=\"thin\"><color rgb=\"FFD9D3E8\"/></bottom><diagonal/></border></borders>" +
            "<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs>" +
            "<cellXfs count=\"12\">" +
            "<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/>" +                                                  // 0 default
            "<xf numFmtId=\"0\" fontId=\"1\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyFont=\"1\"/>" +                                   // 1 title
            "<xf numFmtId=\"0\" fontId=\"2\" fillId=\"2\" borderId=\"1\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment wrapText=\"1\" vertical=\"center\"/></xf>" + // 2 header
            "<xf numFmtId=\"167\" fontId=\"0\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyNumberFormat=\"1\" applyBorder=\"1\"/>" +       // 3 int
            "<xf numFmtId=\"164\" fontId=\"0\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyNumberFormat=\"1\" applyBorder=\"1\"/>" +       // 4 money
            "<xf numFmtId=\"165\" fontId=\"0\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyNumberFormat=\"1\" applyBorder=\"1\"/>" +       // 5 date
            "<xf numFmtId=\"166\" fontId=\"0\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyNumberFormat=\"1\" applyBorder=\"1\"/>" +       // 6 date-time
            "<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\"/>" +                                                  // 7 note
            "<xf numFmtId=\"0\" fontId=\"3\" fillId=\"3\" borderId=\"1\" xfId=\"0\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\"/>" + // 8 total text
            "<xf numFmtId=\"167\" fontId=\"3\" fillId=\"3\" borderId=\"1\" xfId=\"0\" applyNumberFormat=\"1\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\"/>" + // 9 total int
            "<xf numFmtId=\"164\" fontId=\"3\" fillId=\"3\" borderId=\"1\" xfId=\"0\" applyNumberFormat=\"1\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\"/>" + // 10 total money
            "<xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"1\" xfId=\"0\" applyBorder=\"1\"/>" +                                // 11 text / decimal with border
            "</cellXfs><cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles></styleSheet>";

        private static void Add(ZipArchive zip, string name, string content)
        {
            var e = zip.CreateEntry(name, CompressionLevel.Fastest);
            using var w = new StreamWriter(e.Open(), new UTF8Encoding(false));
            w.Write(content);
        }

        private static void Row(StringBuilder sb, int r, IEnumerable<string> cells)
        {
            sb.Append("<row r=\"").Append(r).Append("\">");
            foreach (var c in cells) sb.Append(c);
            sb.Append("</row>");
        }

        private static string Ref(int col, int row) => ColName(col) + row.ToString(CultureInfo.InvariantCulture);

        public static string ColName(int i)
        {
            string s = "";
            for (i++; i > 0; i = (i - 1) / 26) s = (char)('A' + (i - 1) % 26) + s;
            return s;
        }

        private static string Str(int col, int row, string? text, int style) =>
            "<c r=\"" + Ref(col, row) + "\" t=\"inlineStr\" s=\"" + style + "\"><is><t xml:space=\"preserve\">" + Xml(text ?? "") + "</t></is></c>";

        private static string Num(int col, int row, double v, int style) =>
            "<c r=\"" + Ref(col, row) + "\" s=\"" + style + "\"><v>" + v.ToString("R", CultureInfo.InvariantCulture) + "</v></c>";

        private static string Cell(int col, int row, object? v, ColType type, bool total)
        {
            if (v == null || v is DBNull) return "<c r=\"" + Ref(col, row) + "\" s=\"" + (total ? StTotalText : 11) + "\"/>";
            switch (type)
            {
                case ColType.Int:
                case ColType.Money:
                case ColType.Decimal:
                    if (TryNumber(v, out double d))
                        return Num(col, row, d, type == ColType.Int ? (total ? StTotalInt : StInt) : type == ColType.Money ? (total ? StTotalMoney : StMoney) : (total ? StTotalMoney : StDecimal));
                    break;
                case ColType.Date:
                case ColType.DateTime:
                    if (v is DateTime dt)
                    {
                        double oa = ShowTime(dt).ToOADate();
                        return Num(col, row, type == ColType.Date ? Math.Floor(oa) : oa, type == ColType.Date ? StDate : StDateTime);
                    }
                    if (v is DateOnly dOnly) return Num(col, row, dOnly.ToDateTime(TimeOnly.MinValue).ToOADate(), StDate);
                    break;
            }
            return Str(col, row, Convert.ToString(v, CultureInfo.InvariantCulture), total ? StTotalText : 11);
        }

        /// <summary>Times are kept in UTC; the file shows them in India time.</summary>
        private static readonly TimeZoneInfo India = FindIndia();
        private static TimeZoneInfo FindIndia()
        {
            foreach (var id in new[] { "Asia/Kolkata", "India Standard Time" })
                try { return TimeZoneInfo.FindSystemTimeZoneById(id); } catch (Exception) { }
            return TimeZoneInfo.Local;
        }
        public static DateTime ShowTime(DateTime t) => t.Kind == DateTimeKind.Utc ? TimeZoneInfo.ConvertTimeFromUtc(t, India) : t;

        private static bool TryNumber(object v, out double d)
        {
            switch (v)
            {
                case int i: d = i; return true;
                case long l: d = l; return true;
                case short s: d = s; return true;
                case decimal m: d = (double)m; return true;
                case double x: d = x; return true;
                case float f: d = f; return true;
                default: return double.TryParse(Convert.ToString(v, CultureInfo.InvariantCulture), NumberStyles.Float, CultureInfo.InvariantCulture, out d);
            }
        }

        /// <summary>XML text with characters Excel cannot read removed.</summary>
        private static string Xml(string s)
        {
            var clean = new StringBuilder(s.Length);
            foreach (char ch in s)
                if (ch == '\t' || ch == '\n' || ch == '\r' || (ch >= 0x20 && ch != 0xFFFE && ch != 0xFFFF)) clean.Append(ch);
            return SecurityElement.Escape(clean.ToString()) ?? "";
        }
    }
}
