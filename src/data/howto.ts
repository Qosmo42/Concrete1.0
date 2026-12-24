export type HowToStep = {
  key: string
  icon: string
  title: string
  phrase: string
}

export const POOP_STEPS: HowToStep[] = [
  { key: 'p1', icon: 'p1', title: 'Go to the toilet', phrase: 'Go to the toilet' },
  { key: 'p2', icon: 'p2', title: 'Pull down shorts and panty', phrase: 'Pull down shorts and panty' },
  { key: 'p3', icon: 'p3', title: 'Sit on the toilet', phrase: 'Sit on the toilet' },
  { key: 'p4', icon: 'p4', title: 'Poop', phrase: 'Poop' },
  { key: 'p5', icon: 'p5', title: 'Wipe with tissue', phrase: 'Wipe with tissue' },
  { key: 'p6', icon: 'p6', title: 'Flush', phrase: 'Flush' },
  { key: 'p7', icon: 'p7', title: 'Pull up panty and shorts', phrase: 'Pull up panty and shorts' },
]

export const DRESS_STEPS: HowToStep[] = [
  { key: 'panty', icon: 'panty', title: 'Panty', phrase: 'Panty' },
  { key: 'shorts', icon: 'shorts', title: 'Shorts / Pants', phrase: 'Shorts or pants' },
  { key: 'tshirt', icon: 'undershirt', title: 'T-shirt', phrase: 'T-shirt' },
  { key: 'socks', icon: 'socks', title: 'Socks', phrase: 'Socks' },
  { key: 'uniform', icon: 'uniform', title: 'School Uniform', phrase: 'School uniform' },
  { key: 'shoes', icon: 'shoes', title: 'School Shoes', phrase: 'School shoes' },
]

export const CALM_CARDS: HowToStep[] = [
  { key: 'quiet', icon: 'quiet', title: 'Quiet Time', phrase: 'Quiet time' },
  { key: 'calmcorner', icon: 'calmcorner', title: 'Calm Corner', phrase: 'Go to the calm corner' },
  { key: 'mama', icon: 'mama', title: 'Tell Mama', phrase: 'Tell Mama' },
]
