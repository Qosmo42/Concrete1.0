import { withEditor } from './browser.mjs'
import assert from 'node:assert/strict'

function inspect() {
  const { mount, ScoreDocument } = qa
  const pitch = '<pitch><step>C</step><octave>4</octave></pitch>'
  const eighth = '<note>' + pitch + '<duration>1</duration><type>eighth</type></note>'
  const grace = '<note><grace/>' + pitch + '<type>16th</type></note>'
  const score = body => '<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Voice</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>2</divisions><time><beats>6</beats><beat-type>8</beat-type></time></attributes>' + body + '</measure></part></score-partwise>'
  const xml = score('<barline location="left"><ending number="1" type="start"/></barline>' + eighth.repeat(6) + '</measure><measure number="2">' + eighth.repeat(6) + '<barline location="right"><ending number="1" type="stop"/></barline>')
  const doc = ScoreDocument.fromXML(xml)
  const [first, second] = doc.measuresList()
  mount(0, xml)
  const lines = document.querySelectorAll('.studio-underline').length
  const beams = notes => {
    mount(8, score(notes + eighth.repeat(6)))
    return document.querySelectorAll('.grace-beam').length
  }
  const pair = grace.repeat(2)
  const tab = score(eighth.replace('<note>', '<note data-fret-visible="true">') +
    '<note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type><notations><technical><string>1</string><fret>0</fret></technical></notations></note>')
  const main = ScoreDocument.fromXML(ScoreDocument.fromXML(tab).toXML()).allNotes()[0]
  const mixed = '<note>' + pitch + '<duration>6</duration><type>half</type><dot/></note>' +
    '<note><rest/><duration>2</duration><type>quarter</type></note>'
  mount(2, score('<barline location="left"><ending type="start" number="1"/></barline>' + mixed +
    '<barline location="right"><bar-style>light-light</bar-style></barline>').replace('<part-list>', '<work data-score-type="chord"/><part-list>')
    .replace('<beats>6</beats><beat-type>8', '<beats>4</beats><beat-type>4'))
  const melody = document.querySelector('.chord-melody')
  const xs = Array.from(document.querySelectorAll('.chord-score .barline'), el => Number(el.getAttribute('x1')))
  return [xs[2] - xs[1], melody?.textContent, melody?.querySelectorAll('circle').length, first.ending?.length, first.ending?.closed, !!second.ending, lines,
    beams(pair), beams(pair.replaceAll('16th', 'eighth')), main.fretVisible, main.chord[0].string, main.chord[0].fret]
}
await withEditor(async ({ evaluate }) => {
  assert.deepEqual(await evaluate(inspect), [5, '1--0', 0, 2, true, false, 4, 2, 1, true, 1, 0])
})
