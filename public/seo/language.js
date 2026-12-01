(() => {
  const params = new URLSearchParams(window.location.search)
  const requested = params.get('lang')
  const language = requested === 'fr' || requested === 'en'
    ? requested
    : window.location.pathname.startsWith('/en') ? 'en' : null
  if (language) localStorage.setItem('kavelyo-language', language)
  document.documentElement.lang = language || localStorage.getItem('kavelyo-language') || document.documentElement.lang || 'fr'
})()
