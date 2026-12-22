// Mensajes automáticos al afiliado: cálidos, en voseo, sin siglas internas y con el nombre
// de la organización. Los escribe una persona (nunca IA); acá solo se arman.
export function textoMenuDeTemas(organizacion: string, temas: readonly string[]): string {
  const lista = temas.map((tema, i) => `${i + 1}. ${tema}`).join('\n');
  return `¡Hola! Te escribimos de ${organizacion}. Contanos sobre qué es tu consulta respondiendo con el número:\n${lista}`;
}

export const textoTemaRegistrado = (tema: string) =>
  `Registramos tu consulta sobre "${tema}". Una persona del equipo te va a responder por acá.`;

export const textoBajaRecibida = (organizacion: string) =>
  `Listo, no vas a recibir más avisos de ${organizacion}. Si querés consultarnos algo, escribinos cuando quieras.`;

export const textoFueraDeCanal = (organizacion: string) =>
  `Este tema no se atiende por este canal. Escribinos a ${organizacion} por los medios habituales y te orientamos.`;
