# Lets latexmk find
# the class and styles in styles/ and the chapters in chapters/, which are used
# by \input{chapters/...} and inside thesispuc.cls (\input{0-abrevs}).
$ENV{'TEXINPUTS'}   = './chapters//:./styles//:' . ($ENV{'TEXINPUTS'}   // '');
$ENV{'BSTINPUTS'}   = './styles//:'               . ($ENV{'BSTINPUTS'}   // '');
$ENV{'BIBINPUTS'}   = './styles//:'               . ($ENV{'BIBINPUTS'}   // '');
