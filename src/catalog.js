'use strict'

// A small offline catalogue. Entries describe syntax, not installed software.
const { prefixIndex } = require('./prefix')
const packages = new Map()
for (const [topic, names] of [
  [
    'Equations and math symbols',
    'amsmath amsfonts amssymb amsthm mathtools bm mathrsfs unicode-math stmaryrd dsfont bbm cancel physics braket empheq cases ntheorem thmtools',
  ],
  ['Scientific notation and units', 'siunitx mhchem chemformula chemfig circuitikz'],
  [
    'Graphics and figures',
    'graphicx graphics xcolor color tikz pgf pgfplots standalone float caption subcaption subfig wrapfig adjustbox svg pdfpages epstopdf transparent tikz-cd',
  ],
  [
    'Tables and columns',
    'booktabs array longtable multirow tabularx tabulary threeparttable makecell colortbl dcolumn multicol supertabular xltabular nicematrix',
  ],
  ['References and links', 'hyperref cleveref varioref url xurl bookmark xr xr-hyper nameref hypcap'],
  ['Citations and bibliographies', 'natbib biblatex cite csquotes chapterbib bibentry multibib apacite'],
  [
    'Fonts, language and typography',
    'fontenc inputenc fontspec microtype babel polyglossia xeCJK ctex CJKutf8 lmodern newtxtext newtxmath times mathptmx helvet textcomp pifont soul ulem',
  ],
  [
    'Page and section layout',
    'geometry fancyhdr setspace titlesec titletoc parskip indentfirst enumitem enumerate tocloft lineno footmisc ragged2e sectsty authblk abstract appendix lscape pdflscape afterpage placeins',
  ],
  [
    'Code and algorithms',
    'listings minted verbatim fancyvrb algorithm algorithmic algorithmicx algpseudocode algorithm2e pseudocode',
  ],
  [
    'Document utilities',
    'etoolbox xparse expl3 ifthen calc xspace import subfiles comment tcolorbox mdframed todonotes lipsum blindtext acronym glossaries glossaries-extra nomencl',
  ],
  [
    'Math and theorem layout',
    'amscd amsxtra amsbsy amstext amsopn mathdots mathabx esint extarrows nccmath breqn mathastext mathdesign bold-extra bbold eucal eufrak euscript upgreek fourier mathpazo newpxmath newpxtext tensor accents relsize nicefrac xfrac mleftright scalerel stackengine centernot wasysym marvosym MnSymbol derivative diffcoeff commath systeme blkarray youngtab thm-restate aliascnt',
  ],
  [
    'Diagrams and plots',
    'tikzscale tkz-euclide tikzpeople tikzsymbols tikz-3dplot qtree tikz-qtree forest smartdiagram pgfplotstable pgffor pgfkeys pgfcalendar pgfgantt pgfpages pstricks pst-plot pst-node pst-eucl asymptote overpic picture pict2e epsfig psfrag epstopdf-base svg-extract eso-pic wallpaper background pdftexcmds xpicture diagbox wrapfig2 floatrow flafter dblfloatfix stfloats cuted rotating rotfloat subfloat bicaption capt-of newfloat sidecap picinpar',
  ],
  [
    'Table layout',
    'tabularray ltablex xtab tabu hhline bigstrut bigdelim arydshln boldline cellspace tablefootnote threeparttablex ltxtable delarray decimal collcell eqparbox varwidth',
  ],
  [
    'Language and fonts',
    'luatexja luatexja-fontspec luatexja-preset luacode luatexbase luaotfload xeCJKfntef CJK CJKspace CJKnumb zhnumber xpinyin pinyin xunicode xltxtra ucharclasses inputenx tipa soulutf8 textcase libertine libertinus libertinust1math tgtermes tgheros tgpagella tgschola tgcursor tgbonum palatino charter bookman courier utopia inconsolata sourcecodepro sourcesanspro fontawesome5 academicons sansmath fix-cm anyfontsize type1cm type1ec',
  ],
  [
    'References and metadata',
    'bibunits multibbl jurabib backref bibtopic refstyle zref zref-clever zref-abspage zref-lastpage lastpage pageslts hyperxmp hypernat doi breakurl hypdvips hypdoc xcite glossaries-prefix datatool imakeidx makeidx splitidx indextools showkeys showlabels refcount gettitlestring titleref autonum',
  ],
  [
    'Page design and editing',
    'beamerarticle beamerthemesplit appendixnumberbeamer beamerposter animate multimedia pdfcomment changes soulpos marginnote sidenotes endnotes perpage manyfoot bigfoot footnote footnotehyper chngcntr currfile doc fvextra fancybox framed boxedminipage mdwlist minitoc titling fancyref tocbibind quotchap fncychap scrlayer-scrpage scrhack textpos changepage environ xpatch xstring xifthen xkeyval keyval kvoptions kvsetkeys kvdefinekeys xfor forloop ifpdf iftex ifxetex ifluatex ifplatform shellesc catchfile filecontents silence snapshot trimclip collectbox typearea layout a4wide fullpage needspace nowidow balance flushend paracol parcolumns parnotes enumitem-zref tasks paralist easylist dashrule epigraph lettrine letltxmacro leading savetrees xwatermark draftwatermark',
  ],
  [
    'Scientific workflows',
    'chemmacros chemgreek chemnum units unitsdef gensymb numprint nth fmtcount datetime datetime2 textgreek xsim algcompatible algpseudocodex listingsutf8 pythontex upquote verbatimbox moreverb shortvrb filehook catchfilebetweentags hologo latexrelease latexbug luatex85',
  ],
])
  for (const name of names.split(' ')) packages.set(name, topic)

const commands = new Map()
// Each argument becomes a separate editable tab stop, including repeated names.
function add(owner, signatures) {
  for (const sig of signatures.split(/\s+/).filter(Boolean)) {
    const [name, ...args] = sig.split(':')
    commands.set(name, { name, owner, args })
  }
}
add(
  'LaTeX',
  `
  documentclass:class usepackage:package RequirePackage:package begin:environment end:environment
  title:title author:name date:date thanks:text maketitle tableofcontents listoffigures listoftables
  part:title chapter:title section:title subsection:title subsubsection:title paragraph:title subparagraph:title appendix
  input:file include:file includeonly:files bibliography:file bibliographystyle:style cite:key nocite:key label:label ref:label pageref:label
  emph:text textbf:text textit:text texttt:text textsc:text textrm:text textsf:text underline:text footnote:text marginpar:text
  item caption:text centering raggedright raggedleft hline cline:columns multicolumn:columns:format:content
  newpage clearpage pagebreak linebreak newline par smallskip medskip bigskip noindent hfill vfill hspace:length vspace:length
  linewidth textwidth columnwidth textheight baselineskip tiny scriptsize footnotesize small normalsize large Large LARGE huge Huge
  newcommand:command:definition renewcommand:command:definition providecommand:command:definition
  newenvironment:name:begin:end newtheorem:name:heading setlength:command:length setcounter:counter:value
  today LaTeX TeX ldots dots
`,
)
add(
  'LaTeX math',
  `
  frac:numerator:denominator sqrt:expression mathrm:text mathit:text mathbf:text mathsf:text mathtt:text mathcal:letter
  vec:symbol hat:symbol bar:symbol dot:symbol ddot:symbol tilde:symbol widehat:expression widetilde:expression
  overline:expression overbrace:expression underbrace:expression overrightarrow:expression
  left right big Big bigg Bigg quad qquad limits nolimits displaystyle textstyle scriptstyle
  sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh log ln exp lim limsup liminf max min sup inf det dim gcd Pr arg ker deg mod bmod pmod:n
`,
)
add(
  'amsmath',
  'dfrac:numerator:denominator tfrac:numerator:denominator binom:n:k dbinom:n:k tbinom:n:k overset:above:base underset:below:base text:text operatorname:name DeclareMathOperator:command:name eqref:label tag:tag notag nonumber substack:lines boxed:formula boldsymbol:symbol intertext:text numberwithin:counter:section',
)
add('amsthm', 'theoremstyle:style newtheoremstyle:name')
add(
  'graphicx',
  'includegraphics:file graphicspath:paths rotatebox:angle:content scalebox:scale:content resizebox:width:height:content',
)
add(
  'hyperref',
  'href:url:text url:url autoref:label hypersetup:options texorpdfstring:tex:pdf phantomsection',
)
add('cleveref', 'cref:label Cref:label crefrange:first:last Crefrange:first:last')
add('natbib', 'citep:key citet:key citealt:key citealp:key citeauthor:key citeyear:key')
add(
  'biblatex',
  'addbibresource:file printbibliography autocite:key parencite:key textcite:key footcite:key',
)
add('booktabs', 'toprule midrule bottomrule cmidrule:columns addlinespace')
add('multirow', 'multirow:rows:width:content')
add('xcolor', 'color:color textcolor:color:text colorbox:color:text definecolor:name:model:value')
add('siunitx', 'num:number unit:unit qty:number:unit SI:number:unit si:unit')
add('bm', 'bm:symbol')
add('mathrsfs', 'mathscr:letter')
add('mathtools', 'coloneqq DeclarePairedDelimiter:command:left:right')
add('tikz', 'usetikzlibrary:libraries tikz:code node draw coordinate')
add('listings', 'lstset:options lstinputlisting:file')
add('geometry', 'geometry:options')
add('ctex', 'zihao:size songti heiti kaishu')

function symbols(owner, pairs) {
  for (const pair of pairs.split(/\s+/).filter(Boolean)) {
    const [name, glyph] = pair.split(':')
    commands.set(name, { name, owner, glyph, args: [] })
  }
}
symbols(
  'LaTeX math',
  `
  alpha:α beta:β gamma:γ delta:δ epsilon:ϵ varepsilon:ε zeta:ζ eta:η theta:θ vartheta:ϑ iota:ι kappa:κ lambda:λ mu:μ nu:ν xi:ξ pi:π varpi:ϖ rho:ρ varrho:ϱ sigma:σ varsigma:ς tau:τ upsilon:υ phi:ϕ varphi:φ chi:χ psi:ψ omega:ω
  Gamma:Γ Delta:Δ Theta:Θ Lambda:Λ Xi:Ξ Pi:Π Sigma:Σ Upsilon:Υ Phi:Φ Psi:Ψ Omega:Ω
  sum:∑ prod:∏ coprod:∐ int:∫ oint:∮ partial:∂ nabla:∇ infty:∞ pm:± mp:∓ times:× div:÷ cdot:⋅ circ:∘ bullet:∙ ast:∗ star:⋆ cap:∩ cup:∪ bigcap:⋂ bigcup:⋃ sqcup:⊔ sqcap:⊓ otimes:⊗ oplus:⊕ odot:⊙ bigoplus:⨁ bigotimes:⨂
  le:≤ leq:≤ ge:≥ geq:≥ neq:≠ ne:≠ equiv:≡ approx:≈ propto:∝ sim:∼ simeq:≃ cong:≅ ll:≪ gg:≫ prec:≺ succ:≻
  subset:⊂ supset:⊃ subseteq:⊆ supseteq:⊇ in:∈ notin:∉ ni:∋ emptyset:∅ setminus:∖ forall:∀ exists:∃ neg:¬ land:∧ lor:∨ wedge:∧ vee:∨ perp:⊥ parallel:∥ mid:∣ models:⊨ vdash:⊢ bot:⊥ top:⊤
  to:→ mapsto:↦ rightarrow:→ leftarrow:← leftrightarrow:↔ Rightarrow:⇒ Leftarrow:⇐ Leftrightarrow:⇔ iff:⟺ longrightarrow:⟶ longleftarrow:⟵ Longrightarrow:⟹ Longleftarrow:⟸ uparrow:↑ downarrow:↓
  langle:⟨ rangle:⟩ lceil:⌈ rceil:⌉ lfloor:⌊ rfloor:⌋ vert:| Vert:‖ angle:∠ triangle:△ ell:ℓ hbar:ℏ Re:ℜ Im:ℑ aleph:ℵ cdots:⋯ vdots:⋮ ddots:⋱
`,
)
symbols(
  'amssymb',
  'leqslant:⩽ geqslant:⩾ nleq:≰ ngeq:≱ subsetneq:⊊ supsetneq:⊋ varnothing:∅ therefore:∴ because:∵ checkmark:✓ square:□ blacksquare:■ triangleq:≜ lesssim:≲ gtrsim:≳',
)
symbols('amsmath', 'iint:∬ iiint:∭ dotsb:⋯ dotsc:… implies:⟹ impliedby:⟸')
add('amsfonts', 'mathbb:letters mathfrak:letters')

add(
  'LaTeX',
  [
    'pagestyle:style thispagestyle:style pagenumbering:style markboth:left:right markright:right frontmatter mainmatter backmatter cleardoublepage nopagebreak nolinebreak flushbottom raggedbottom onecolumn twocolumn enlargethispage:length',
    'addcontentsline:file:level:title addtocontents:file:content addtocounter:counter:value newcounter:counter stepcounter:counter refstepcounter:counter value:counter arabic:counter roman:counter Roman:counter alph:counter Alph:counter fnsymbol:counter',
    'linespread:factor addtolength:command:length newlength:command settowidth:command:content settoheight:command:content settodepth:command:content parindent parskip columnsep tabcolsep arraystretch unitlength baselinestretch',
    'normalfont rmfamily sffamily ttfamily mdseries bfseries itshape slshape scshape upshape textnormal:text textmd:text textup:text textsl:text textsuperscript:text textsubscript:text textbackslash textasciitilde textasciicircum textbar textless textgreater textemdash textendash LaTeXe MakeUppercase:text MakeLowercase:text fontsize:size:skip selectfont',
    'mbox:content fbox:content makebox:content framebox:content parbox:width:content raisebox:distance:content rule:width:height strut phantom:content hphantom:content vphantom:content smash:content ensuremath:formula footnotemark footnotetext:text bibitem:key index:entry makeindex',
    'AtBeginDocument:code AtEndDocument:code renewenvironment:name:begin:end newif newcount protect relax indent hyphenation:words discretionary:pre:post:normal slash stretch:factor',
    'newsavebox:command savebox:command:content usebox:command verb shortstack:content',
  ].join(' '),
)
add(
  'LaTeX math',
  'mathord:atom mathop:atom mathbin:atom mathrel:atom mathopen:atom mathclose:atom mathpunct:atom mathinner:atom mathnormal:letters mathstrut scriptscriptstyle overleftarrow:expression stackrel:above:base check:symbol breve:symbol acute:symbol grave:symbol bigl bigr Bigl Bigr biggl biggr Biggl Biggr choose hom lg coth',
)
add(
  'amsmath',
  'cfrac:numerator:denominator genfrac:left:right:thickness:style:numerator:denominator sideset:left:right:operator underleftarrow:expression underrightarrow:expression overleftrightarrow:expression underleftrightarrow:expression dddot:symbol ddddot:symbol xleftarrow:label xrightarrow:label allowdisplaybreaks displaybreak mathring:symbol pmb:expression raisetag:length injlim projlim varlimsup varliminf varinjlim varprojlim nobreakdash',
)
add(
  'mathtools',
  'DeclarePairedDelimiterX mathclap:expression mathllap:expression mathrlap:expression cramped:expression smashoperator:operator shortintertext:text MoveEqLeft Aboxed:equation xleftrightarrow:label xRightarrow:label xLeftarrow:label xLeftrightarrow:label xmapsto:label xhookrightarrow:label xhookleftarrow:label mathtoolsset:options',
)
add('amsthm', 'qed qedhere pushQED:command popQED')
add(
  'physics',
  'abs:expression norm:expression eval:expression order:expression comm:left:right anticommutator:left:right vb:vector va:vector vu:vector dv:function:variable pdv:function:variable fdv:function:variable bra:state ket:state braket:left:right innerproduct:left:right outerproduct:left:right expectationvalue:operator matrixquantity:matrix trace tr rank erf',
)
add(
  'siunitx',
  'numrange:from:to qtyrange:from:to:unit qtylist:numbers:unit numlist:numbers ang:angle sisetup:options DeclareSIUnit:command:unit DeclareSIPrefix:command:symbol:power per squared cubed kilogram gram metre second kelvin mole ampere candela hertz newton pascal joule watt coulomb volt ohm farad radian degree degreeCelsius electronvolt pico nano micro milli centi kilo mega giga tera',
)
add('mhchem', 'ce:reaction pu:quantity')
add('chemfig', 'chemfig:structure')
add('cancel', 'cancel:expression bcancel:expression xcancel:expression cancelto:value:expression')
add(
  'xcolor',
  'pagecolor:color colorlet:name:color providecolor:name:model:value fcolorbox:border:background:text',
)
add('colortbl', 'rowcolor:color cellcolor:color columncolor:color arrayrulecolor:color')
add('array', 'newcolumntype:column:definition arraybackslash extrarowheight')
add('tabularx', 'tabularxcolumn:width')
add('makecell', 'makecell:content thead:heading Xhline:width')
add('longtable', 'endfirsthead endhead endfoot endlastfoot')
add('booktabs', 'specialrule:width:above:below morecmidrules')
add('caption', 'captionsetup:options captionof:type:caption')
add('subcaption', 'subcaption:caption subcaptionbox:caption:content subref:label')
add('tikz', 'path fill filldraw clip foreach tikzset:options tikzstyle shade pattern matrix graph')
add(
  'pgfplots',
  'pgfplotsset:options addplot addlegendentry:entry legend:entries usepgfplotslibrary:libraries',
)
add(
  'hyperref',
  'hyperlink:target:text hypertarget:name:text pdfbookmark:title:id hyperbaseurl:url pdfstringdef:command:string pdfstringdefDisableCommands:commands',
)
add(
  'cleveref',
  'crefname:type:singular:plural Crefname:type:singular:plural cpageref:label Cpageref:label namecref:label nameCref:label labelcref:label crefalias:counter:type',
)
add('varioref', 'vref:label Vref:label vpageref:label')
add('nameref', 'nameref:label')
add('xr', 'externaldocument:file')
add(
  'biblatex',
  'citefield:key:field citetitle:key citedate:key fullcite:key footfullcite:key smartcite:key supercite:key autocites:key parencites:key textcites:key defbibheading:name:definition DeclareFieldFormat:field:format AtEveryBibitem:code ExecuteBibliographyOptions:options',
)
add('natbib', 'citeyearpar:key citetext:text setcitestyle:options bibpunct')
add('csquotes', 'enquote:text foreignquote:language:text blockquote:text textquote:text')
add(
  'algpseudocode',
  'State Statex Require Ensure Comment:text If:condition ElsIf:condition Else EndIf For:condition ForAll:condition EndFor While:condition EndWhile Repeat Until:condition Function:name:arguments EndFunction Procedure:name:arguments EndProcedure Return Call:name:arguments',
)
add(
  'algorithm2e',
  'KwIn:input KwOut:output KwData:data KwResult:result SetKwFunction:command:name SetKwInOut:command:name tcp:text tcc:text SetAlgoLined SetAlgoVlined DontPrintSemicolon',
)
add('enumitem', 'setlist:options newlist:name:type:levels')
add(
  'fancyhdr',
  'fancyhf:content fancyhead:content fancyfoot:content lhead:content chead:content rhead:content lfoot:content cfoot:content rfoot:content headrulewidth footrulewidth',
)
add('geometry', 'newgeometry:options restoregeometry savegeometry:name loadgeometry:name')
add('setspace', 'singlespacing onehalfspacing doublespacing setstretch:factor')
add(
  'fontspec',
  'setmainfont:font setsansfont:font setmonofont:font newfontfamily:command:font fontspec:font',
)
add(
  'xeCJK',
  'setCJKmainfont:font setCJKsansfont:font setCJKmonofont:font setCJKfamilyfont:family:font CJKfamily:family xeCJKsetup:options',
)
add('ctex', 'ctexset:options fangsong youyuan lishu')
add(
  'unicode-math',
  'setmathfont:font symbf:letters symit:letters symbb:letters symcal:letters symrm:letters',
)
add(
  'glossaries',
  'newglossaryentry:key:options newacronym:key:short:long gls:key Gls:key glspl:key glsentryname:key printglossaries makeglossaries',
)
add('acronym', 'ac:key acp:key acs:key acl:key acf:key acro:key:definition')
add('todonotes', 'todo:note missingfigure:description listoftodos')
add(
  'xparse',
  'NewDocumentCommand:command:signature:definition RenewDocumentCommand:command:signature:definition NewDocumentEnvironment:name:signature:begin:end',
)
add('import', 'import:directory:file subimport:directory:file')
add('subfiles', 'subfile:file')
add('minted', 'inputminted:language:file mintinline:language:code setminted:options')
add('ulem', 'uline:text uuline:text sout:text xout:text uwave:text')
add('soul', 'hl:text st:text')
add('lipsum', 'lipsum')
symbols(
  'LaTeX math',
  'hookleftarrow:↩ hookrightarrow:↪ longmapsto:⟼ longleftrightarrow:⟷ Longleftrightarrow:⟺ nearrow:↗ searrow:↘ swarrow:↙ nwarrow:↖ updownarrow:↕ Uparrow:⇑ Downarrow:⇓ Updownarrow:⇕ rightleftharpoons:⇌ leftharpoonup:↼ leftharpoondown:↽ rightharpoonup:⇀ rightharpoondown:⇁ bigvee:⋁ bigwedge:⋀ bigodot:⨀ biguplus:⨄ bigsqcup:⨆ uplus:⊎ sqsubseteq:⊑ sqsupseteq:⊒ triangleleft:◃ triangleright:▹ diamond:⋄ ominus:⊖ oslash:⊘ bigcirc:◯ dagger:† ddagger:‡ amalg:⨿ wr:≀ prime:′ imath:ı jmath:ȷ wp:℘ natural:♮ sharp:♯ flat:♭ clubsuit:♣ diamondsuit:♢ heartsuit:♡ spadesuit:♠ surd:√ preceq:⪯ succeq:⪰ asymp:≍ doteq:≐ bowtie:⋈',
)
symbols(
  'amssymb',
  'nexists:∄ complement:∁ Bbbk:𝕜 eth:ð hslash:ℏ digamma:ϝ varkappa:ϰ beth:ℶ gimel:ℷ daleth:ℸ boxplus:⊞ boxminus:⊟ boxtimes:⊠ boxdot:⊡ dotplus:∔ circledast:⊛ circledcirc:⊚ circleddash:⊝ divideontimes:⋇ ltimes:⋉ rtimes:⋊ smallsetminus:∖ bigstar:★ blacktriangle:▲ blacktriangledown:▼ blacklozenge:⧫ lozenge:◊ measuredangle:∡ sphericalangle:∢ Subset:⋐ Supset:⋑ nsubseteq:⊈ nsupseteq:⊉ subseteqq:⫅ supseteqq:⫆ trianglelefteq:⊴ trianglerighteq:⊵ sqsubset:⊏ sqsupset:⊐ lessapprox:⪅ gtrapprox:⪆ lneq:⪇ gneq:⪈ leqq:≦ geqq:≧ doteqdot:≑ eqcirc:≖ circeq:≗ precsim:≾ succsim:≿ Vdash:⊩ vDash:⊨ nvdash:⊬ nmid:∤ nparallel:∦ curvearrowleft:↶ curvearrowright:↷ circlearrowleft:↺ circlearrowright:↻ twoheadleftarrow:↞ twoheadrightarrow:↠ leftleftarrows:⇇ rightrightarrows:⇉ leftrightarrows:⇆ rightleftarrows:⇄ leftrightharpoons:⇋ rightsquigarrow:⇝ nrightarrow:↛ nleftarrow:↚ nRightarrow:⇏ nLeftarrow:⇍ nLeftrightarrow:⇎',
)
const matchCommands = prefixIndex(commands.values())
const matchPackages = prefixIndex(Array.from(packages, ([name, owner]) => ({ name, owner })))
module.exports = { commands, packages, matchCommands, matchPackages }
