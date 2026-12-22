"""Word table width preferences, including the legacy padding model."""

from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn

from .wordml import xml


def fit_inline_tables(doc, *, apply: bool):
    """Set top-level inline tables to the text column. Word percentages are in fiftieths."""
    full_width = 100 * 50
    pending = []
    inline = False
    for number, table in enumerate(doc.tables, 1):
        prop = table._tbl.tblPr
        if prop.find(qn("w:tblpPr")) is not None:
            continue
        inline = True
        width = prop.find(qn("w:tblW"))
        current = (width.get(qn("w:type")), width.get(qn("w:w"))) if width is not None else None
        if current == ("pct", str(full_width)) and table.alignment == WD_TABLE_ALIGNMENT.CENTER:
            continue
        if not apply:
            size = "inherited" if current is None else " ".join(str(v) for v in current)
            pending.append(
                dict(
                    target=f"table:{number}",
                    property="preferred_width",
                    before=f"{size}, {table.alignment or 'default'}",
                    after="100%, centered",
                )
            )
            continue
        if width is None:
            width = xml("tblW")
            prop.insert_element_before(
                width,
                "w:jc",
                "w:tblCellSpacing",
                "w:tblInd",
                "w:tblBorders",
                "w:shd",
                "w:tblLayout",
                "w:tblCellMar",
                "w:tblLook",
            )
        width.set(qn("w:type"), "pct")
        width.set(qn("w:w"), str(full_width))
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
    # Earlier Word modes place the outer padding outside the preferred width.
    if inline:
        settings = doc.settings.element
        modes = settings.xpath('./w:compat/w:compatSetting[@w:name="compatibilityMode"]')
        mode = int(modes[-1].get(qn("w:val"))) if modes else None
        first_modern_mode = 15
        if mode is None or mode < first_modern_mode:
            if not apply:
                pending.append(
                    dict(
                        target="document",
                        property="compatibilityMode",
                        before=mode,
                        after=first_modern_mode,
                    )
                )
            elif modes:
                modes[-1].set(qn("w:val"), str(first_modern_mode))
            else:
                compat = settings.find(qn("w:compat"))
                if compat is None:
                    compat = xml("compat")
                    settings.insert_element_before(
                        compat, "w:rsids", "w:themeFontLang", "w:clrSchemeMapping"
                    )
                compat.append(
                    xml(
                        "compatSetting",
                        name="compatibilityMode",
                        uri="http://schemas.microsoft.com/office/word",
                        val=first_modern_mode,
                    )
                )
    return pending
