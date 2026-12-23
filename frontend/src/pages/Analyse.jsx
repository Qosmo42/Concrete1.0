import Assistant from './Assistant'

// The document-analysis tool is the assistant locked on the "analyse" methodology, with its
// own conversation. Images and PDFs go through the same attachment pipeline (vision or OCR).
export default function Analyse() {
  return (
    <Assistant
      fixedMode="analyse"
      store="svtai.analyse"
      title="Analyse de documents"
      subtitle="Joignez un document (photo, capture, PDF) : graphique, tableau, schéma ou texte d’exercice. Ilmova applique la méthodologie d’analyse du BAC."
      intro="Cliquez sur 📎 pour joindre une image ou un PDF, puis posez votre question (ex. « Analyse ce graphique » ou la question de l’exercice)."
      examples={[
        'Quelle est la méthode pour analyser une courbe au BAC ?',
        'Comment interpréter un tableau de résultats expérimentaux ?',
      ]}
    />
  )
}
