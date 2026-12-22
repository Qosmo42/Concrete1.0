"""Shared, unit-explicit layout policy for templates, editors and rendered pages."""

import json
from hashlib import sha256
from pathlib import Path
from typing import Annotated, Literal, Self

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .artifacts import write

MM = Annotated[float, Field(ge=0, allow_inf_nan=False)]
PositiveInt = Annotated[int, Field(ge=1)]


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Layout(Model):
    width: MM = 210
    height: MM = 297
    top: MM = 25
    bottom: MM = 25
    left: MM = 25
    right: MM = 25
    gutter: MM = 0
    binding: Literal["left", "mirror"] = "left"

    @model_validator(mode="after")
    def space(self) -> Self:
        if self.width <= self.left + self.right + self.gutter or self.height <= self.top + self.bottom:
            raise ValueError("Margins leave no writing area")
        return self

    def centered(self) -> Self:
        margin = (self.left + self.right + self.gutter) / 2
        return self.model_copy(update={"left": margin, "right": margin, "gutter": 0, "binding": "left"})

    def origin(self, page: int) -> float:
        return self.right if self.binding == "mirror" and page % 2 == 0 else self.left + self.gutter


class Typography(Model):
    latin: str | None = None
    east_asia: str | None = None
    size_pt: float | None = Field(None, gt=0)
    line_pt: float | None = Field(None, gt=0)
    bold: bool | None = None


class HeaderChecks(Model):
    """Optional checks against rendered glyphs and the header rule."""

    fonts: list[str] = Field(default_factory=list)
    size: bool = True
    rule: bool = True
    rule_tolerance_mm: MM = 1


class RunningHead(Model):
    odd: str
    even: str
    from_section: PositiveInt = 1
    from_page: PositiveInt = 1
    size_pt: float = Field(9, gt=0)
    font: str = "Times New Roman"
    east_asia: str = "宋体"
    verify: HeaderChecks | None = None
    section_titles: dict[PositiveInt, str] = Field(default_factory=dict)

    @model_validator(mode="after")
    def plain(self) -> Self:
        if any(
            ch in s for s in (self.odd, self.even, *self.section_titles.values()) for ch in '"\\\r\n{}'
        ):
            raise ValueError("Only plain running titles are supported")
        return self

    def at(self, section: int) -> Self:
        return self.model_copy(update={"odd": self.section_titles.get(section, self.odd)})


class BookmarkCheck(Model):
    """An exported PDF outline entry, with an optional physical-page constraint."""

    page: PositiveInt | None = None
    recto: bool = False


class Profile(Model):
    schema_version: Literal[1] = 1
    name: str = "Document"
    page_mm: Layout = Field(default_factory=Layout)
    section_mm: dict[PositiveInt, Layout] = Field(default_factory=dict)
    styles: dict[str, Typography] = Field(default_factory=dict)
    headers: RunningHead | None = None
    # Physical PDF page numbers, separate from Word's displayed numbers.
    body_page: PositiveInt = 1
    page_sections: dict[PositiveInt, PositiveInt] = Field(default_factory=dict)
    anchor: Literal["none", "first", "leftmost"] = "none"
    folio: str | None = None
    tolerance_mm: MM = 0.5
    check_bounds: bool = True
    fit_tables: bool = False
    bookmarks: dict[str, BookmarkCheck] = Field(default_factory=dict)
    evidence: dict[str, str] = Field(default_factory=dict)

    @model_validator(mode="after")
    def check(self) -> Self:
        if any(x.binding != self.page_mm.binding for x in self.section_mm.values()):
            raise ValueError("Word mirror margins apply to the whole document")
        if self.folio is not None and "{n}" not in self.folio:
            raise ValueError("Use {n} in the page number pattern")
        return self

    @property
    def revision(self) -> str:
        serialized = json.dumps(self.model_dump(mode="json"), sort_keys=True, separators=(",", ":"))
        return sha256(serialized.encode()).hexdigest()

    def layout(self, section: int) -> Layout:
        return self.section_mm.get(section, self.page_mm)

    def centered(self) -> Self:
        return self.model_copy(
            update={
                "page_mm": self.page_mm.centered(),
                "section_mm": {index: layout.centered() for index, layout in self.section_mm.items()},
            }
        )

    @classmethod
    def load(cls, path: Path) -> Self:
        raw = path.read_text(encoding="utf-8-sig")
        return cls.model_validate(
            json.loads(raw) if path.suffix.lower() == ".json" else yaml.safe_load(raw)
        )

    def dump(self, path: Path) -> None:
        obj = self.model_dump(mode="json", exclude_none=True)
        write(
            path,
            json.dumps(obj, ensure_ascii=False, indent=2)
            if path.suffix.lower() == ".json"
            else yaml.safe_dump(obj, allow_unicode=True, sort_keys=False),
        )
