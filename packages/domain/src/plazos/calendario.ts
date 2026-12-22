// Horario de atención de una organización. Todo se calcula en UTC y se interpreta
// en la zona horaria de la organización.
export type Calendario = {
  zonaHoraria: string;
  // dia: 0 = domingo. Hora local 'HH:MM'. Un día puede tener varios tramos.
  horarios: readonly { dia: number; desde: string; hasta: string }[];
  // Fechas locales 'yyyy-MM-dd'.
  feriados: readonly string[];
};
