"""
Esquemas Pydantic v2 estrictos para validar fichas de guías y pasos base
de Adobe Illustrator, Photoshop e InDesign en CI/CD y en tiempo de carga.
"""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field, field_validator

ProgramaSoportado = Literal["illustrator", "photoshop", "indesign"]


class AtajoTecladoSchema(BaseModel):
    model_config = ConfigDict(extra="allow")
    windows: str = Field(default="")
    mac: str = Field(default="")


class RescateSchema(BaseModel):
    model_config = ConfigDict(extra="allow")
    etiqueta: str = Field(min_length=2)
    aviso: str = Field(min_length=5)
    guia_rescate_id: Optional[str] = None


class PasoBaseSchema(BaseModel):
    model_config = ConfigDict(extra="allow")
    titulo_corto: str = Field(min_length=2)
    texto: str = Field(min_length=5)
    media: Optional[str] = None
    confirmacion: Optional[str] = None
    rescate: Optional[RescateSchema] = None


class PasoRefSchema(BaseModel):
    model_config = ConfigDict(extra="allow")
    ref: str = Field(min_length=2)


class PasoNormalSchema(BaseModel):
    model_config = ConfigDict(extra="allow")
    tipo: Optional[Literal["paso"]] = "paso"
    titulo_corto: str = Field(min_length=2)
    texto: str = Field(min_length=5)
    media: Optional[str] = None
    confirmacion: Optional[str] = None
    rescate: Optional[RescateSchema] = None


class RamaSchema(BaseModel):
    model_config = ConfigDict(extra="allow")
    id_rama: str = Field(min_length=1)
    etiqueta_boton: str = Field(min_length=2)
    palabras_clave: List[str] = Field(default_factory=list)
    pasos: List[Union[PasoRefSchema, PasoNormalSchema, Dict[str, Any]]] = Field(min_length=1)


class BifurcacionSchema(BaseModel):
    model_config = ConfigDict(extra="allow")
    tipo: Literal["bifurcacion"]
    pregunta: str = Field(min_length=3)
    ramas: List[RamaSchema] = Field(min_length=2)


class GuiaSchema(BaseModel):
    model_config = ConfigDict(extra="allow")
    id: str = Field(min_length=3)
    programa: ProgramaSoportado
    categoria: str = Field(min_length=2)
    titulo: str = Field(min_length=3)
    preguntas_frecuentes: List[str] = Field(min_length=1)
    ruta_resumen: str = Field(min_length=3)
    atajo_teclado: AtajoTecladoSchema
    pasos: List[Union[BifurcacionSchema, PasoRefSchema, PasoNormalSchema]] = Field(min_length=1)
    consejo_profe: str = Field(default="")
    es_rescate: bool = Field(default=False)
    sintomas: List[str] = Field(default_factory=list)

    @field_validator("preguntas_frecuentes")
    @classmethod
    def validar_faqs_no_vacias(cls, valor: List[str]) -> List[str]:
        limpias = [str(v).strip() for v in valor if str(v).strip()]
        if not limpias:
            raise ValueError("preguntas_frecuentes debe incluir al menos una pregunta no vacía.")
        return limpias
