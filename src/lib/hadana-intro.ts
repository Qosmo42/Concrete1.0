// Runs before paint (rendered by the server page): skip the intro on repeat visits or reduced motion.
export const INTRO_PRE = `try{if(sessionStorage.getItem('hd-intro-seen')||matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('hd-skip-intro')}catch(e){}`;
