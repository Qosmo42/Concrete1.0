if (new URLSearchParams(location.search).has('home')) {
  void import('./home.jsx')
} else if (new URLSearchParams(location.search).has('developers')) {
  void import('./developers.jsx')
} else if (new URLSearchParams(location.search).has('lite')) {
  void import('./lite.jsx')
} else {
  void import('./workspace.jsx')
}
