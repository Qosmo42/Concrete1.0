// Would you rather — one shared question a day for Alex & Chloe.
// The same question for both of them, picked from the date, so they
// can compare answers. Each picks A or B once a day; when both have
// picked, the page reveals whether they matched. A match earns each
// of them 2 tokens. Pure helpers are exported so tests can check the
// question picking, matching and streak logic without a DOM.
//
// Shared answers live in data/would-you-rather.json on GitHub, the
// same journal pattern as the plant (see functions/api/plant.js).

export const MATCH_TOKENS = 2;
export const LOCAL_KEY = 'would-you-rather-local';
export const AWARD_KEY = 'would-you-rather-awarded-';
export const MAX_STORED_DAYS = 120;
export const HISTORY_DAYS = 7;

// One question a day, same for both. Short, sweet and silly — nothing
// mean, nothing about kissing, nothing that needs knowing anyone else.
export const QUESTIONS = [
  { a: 'Eat pizza for every meal for a week', b: 'Eat ice cream for every meal for a week' },
  { a: 'Only ever drink bubble tea', b: 'Only ever drink milkshakes' },
  { a: 'Have breakfast for dinner every night', b: 'Have dinner for breakfast every morning' },
  { a: 'Never eat chocolate again', b: 'Never eat chips again' },
  { a: 'Cook every meal together', b: 'Get takeaway every meal together' },
  { a: 'Eat a whole cake by yourself', b: 'Share one tiny cupcake with each other' },
  { a: 'Always have popcorn at the movies', b: 'Always have lollies at the movies' },
  { a: 'Eat spaghetti with chopsticks forever', b: 'Eat rice with a fork forever' },
  { a: 'Have a personal chef', b: 'Have a personal driver' },
  { a: 'Only eat food that is pink', b: 'Only eat food that is blue' },
  { a: 'Live by the beach', b: 'Live in the mountains' },
  { a: 'Travel the world together', b: 'Stay home and be cosy together' },
  { a: 'Go on a road trip with no plan', b: 'Go on a holiday with every hour planned' },
  { a: 'Visit space for a day', b: 'Visit the bottom of the ocean for a day' },
  { a: 'Always travel by train', b: 'Always travel by plane' },
  { a: 'Live in a treehouse', b: 'Live in a houseboat' },
  { a: 'Have a holiday in the snow', b: 'Have a holiday in the sun' },
  { a: 'Explore a haunted house', b: 'Explore a deep cave' },
  { a: 'Fly', b: 'Be invisible' },
  { a: 'Read minds', b: 'See the future' },
  { a: 'Talk to animals', b: 'Speak every language' },
  { a: 'Teleport anywhere', b: 'Time travel anywhere' },
  { a: 'Have a pet dragon', b: 'Have a pet unicorn' },
  { a: 'Be super strong', b: 'Be super fast' },
  { a: 'Never need sleep', b: 'Never need to eat' },
  { a: 'Turn invisible every time you sneeze', b: 'Turn bright pink every time you laugh' },
  { a: 'Have a third eye', b: 'Have a second nose' },
  { a: 'Always know the time', b: 'Always know which way is north' },
  { a: 'Pause time whenever you want', b: 'Rewind time by 10 seconds whenever you want' },
  { a: 'Hear what animals are thinking', b: 'Hear what plants are thinking' },
  { a: 'Watch the sunrise together', b: 'Watch the sunset together' },
  { a: 'Slow dance in the kitchen', b: 'Slow dance in the rain' },
  { a: 'Have a picnic in the park', b: 'Have a movie night in a blanket fort' },
  { a: 'Get matching friendship bracelets', b: 'Get matching phone cases' },
  { a: 'Write each other a letter every week', b: 'Make each other a playlist every week' },
  { a: 'Hold hands everywhere you go', b: 'Always walk in step together' },
  { a: 'Have a secret handshake', b: 'Have a secret code word' },
  { a: 'Always sit on the same side of the table', b: 'Always sit opposite each other' },
  { a: 'Share one umbrella in the rain', b: 'Share one milkshake with two straws' },
  { a: 'Say goodnight in person every night', b: 'Say good morning in person every morning' },
  { a: 'Always be 10 minutes early', b: 'Always be 10 minutes late' },
  { a: 'Never use a phone again', b: 'Never watch TV again' },
  { a: 'Do all the cooking', b: 'Do all the cleaning' },
  { a: 'Have a robot that cleans', b: 'Have a robot that cooks' },
  { a: 'Wear the same outfit every day', b: 'Wear a different costume every day' },
  { a: 'Only whisper for a whole day', b: 'Only sing everything for a whole day' },
  { a: 'Always have wet socks', b: 'Always have an itchy nose' },
  { a: 'Talk like a pirate for a day', b: 'Walk backwards for a day' },
  { a: 'Laugh at every joke', b: 'Smile at every stranger' },
  { a: 'Know every song lyric', b: 'Know every movie quote' },
  { a: 'Never lose at board games', b: 'Never lose at video games' },
  { a: 'Be amazing at dancing', b: 'Be amazing at singing' },
  { a: 'Play one game forever', b: 'Play a new game every day' },
  { a: 'Always win at rock paper scissors', b: 'Always win at guessing games' },
  { a: 'Have a theme song play when you walk in', b: 'Have applause when you walk in' },
  { a: 'Be the funniest person in the room', b: 'Be the smartest person in the room' },
  { a: 'Make everyone laugh', b: 'Make everyone feel calm' },
  { a: 'Have a laugh like a dolphin', b: 'Have a sneeze like a foghorn' },
  { a: 'Have a puppy follow you everywhere', b: 'Have a kitten follow you everywhere' },
  { a: 'Swim with dolphins', b: 'Ride an elephant' },
  { a: 'Breathe underwater', b: 'Climb any tree' },
  { a: 'Have a garden full of sunflowers', b: 'Have a garden full of roses' },
  { a: 'Live with 10 dogs', b: 'Live with 10 cats' },
  { a: 'Understand what your pet is thinking', b: 'Have your pet understand what you are thinking' },
  { a: 'Always eat dessert first', b: 'Never eat dessert again' },
  { a: 'Have unlimited snacks', b: 'Have unlimited hugs' },
  { a: 'Always know what the other person is thinking', b: 'Always know what the other person is craving' },
  { a: 'Freeze time for a cuddle', b: 'Rewind a funny moment' },
  { a: 'Have a picnic on the moon', b: 'Have a picnic at the bottom of the sea' },
  { a: 'Always have your favourite song stuck in your head', b: 'Always have your favourite movie scene playing in your head' },
  { a: 'Give up your phone for a week', b: 'Give up your favourite food for a month' },
  { a: 'Spend a day at a theme park', b: 'Spend a day at the beach' },
  { a: 'Only ever eat toast', b: 'Only ever eat cereal' },
  { a: 'Have pancakes every morning', b: 'Have waffles every morning' },
  { a: 'Eat a giant burger', b: 'Eat a giant burrito' },
  { a: 'Drink hot chocolate every day', b: 'Drink lemonade every day' },
  { a: 'Have a chocolate fountain at home', b: 'Have a popcorn machine at home' },
  { a: 'Eat only crunchy food', b: 'Eat only squishy food' },
  { a: 'Have a fridge that never runs out of cheese', b: 'Have a fridge that never runs out of fruit' },
  { a: 'Eat dinner in a treehouse', b: 'Eat breakfast on a boat' },
  { a: 'Have spaghetti for your birthday cake', b: 'Have pizza for your birthday cake' },
  { a: 'Only eat food you can eat with your hands', b: 'Only eat food you need a spoon for' },
  { a: 'Have a lifetime supply of lollies', b: 'Have a lifetime supply of chips' },
  { a: 'Have breakfast in bed every day', b: 'Have dinner by candlelight every day' },
  { a: 'Make a sandwich as tall as you', b: 'Make a pizza as wide as you' },
  { a: 'Have a snack drawer that refills itself', b: 'Have a drink bottle that never empties' },
  { a: 'Eat ice cream in winter', b: 'Eat hot soup in summer' },
  { a: 'Have a picnic breakfast', b: 'Have a picnic dinner' },
  { a: 'Have a cake that tastes like pizza', b: 'Have a pizza that tastes like cake' },
  { a: 'Have a food truck follow you around', b: 'Have an ice cream van follow you around' },
  { a: 'Taste every flavour of ice cream in the world', b: 'Taste every flavour of chips in the world' },
  { a: 'Have dinner with a king', b: 'Have dinner with a pirate' },
  { a: 'Sleep in a castle', b: 'Sleep in a lighthouse' },
  { a: 'Ride a camel through the desert', b: 'Ride a husky sled through the snow' },
  { a: 'Visit a chocolate factory', b: 'Visit a lolly factory' },
  { a: 'Go camping in the backyard', b: 'Go camping in the forest' },
  { a: 'Travel by hot air balloon', b: 'Travel by submarine' },
  { a: 'Live in a house made of gingerbread', b: 'Live in a house made of chocolate' },
  { a: 'Visit the North Pole', b: 'Visit the South Pole' },
  { a: 'Walk across a rope bridge', b: 'Walk through a tunnel of lights' },
  { a: 'Have a holiday on a farm', b: 'Have a holiday in a big city' },
  { a: 'Ride a rollercoaster all day', b: 'Ride a merry-go-round all day' },
  { a: 'Sleep under the stars', b: 'Sleep in a blanket fort' },
  { a: 'Visit a volcano', b: 'Visit a waterfall' },
  { a: 'Go to a water park', b: 'Go to a zoo' },
  { a: 'Live on a pirate ship', b: 'Live on a train' },
  { a: 'Explore a maze made of hedges', b: 'Explore a maze of mirrors' },
  { a: 'Have a map that shows treasure', b: 'Have a compass that points to fun' },
  { a: 'Fly like a bird', b: 'Swim like a fish' },
  { a: 'Be able to talk to birds', b: 'Be able to talk to fish' },
  { a: 'Have a magic carpet', b: 'Have a magic wand' },
  { a: 'Turn into a cat for a day', b: 'Turn into a bird for a day' },
  { a: 'Make anything you draw come to life', b: 'Make anything you say come true' },
  { a: 'Have a cloak of invisibility', b: 'Have boots that let you jump over houses' },
  { a: 'Control the weather', b: 'Control the tides' },
  { a: 'Have super hearing', b: 'Have super eyesight' },
  { a: 'Be able to freeze water with a touch', b: 'Be able to melt ice with a touch' },
  { a: 'Have a pet phoenix', b: 'Have a pet griffin' },
  { a: 'Shrink to the size of a mouse', b: 'Grow to the size of a giant' },
  { a: 'Have a pocket that holds anything', b: 'Have a bag that makes anything you want' },
  { a: 'Talk to your future self', b: 'Talk to your past self' },
  { a: 'Be able to run on water', b: 'Be able to walk on clouds' },
  { a: 'Have a magic key that opens any door', b: 'Have a magic book that answers any question' },
  { a: 'Turn into any animal', b: 'Turn into any object' },
  { a: 'Make it rain sprinkles', b: 'Make it snow marshmallows' },
  { a: 'Be able to read a book in one second', b: 'Be able to write a book in one day' },
  { a: 'Have a pet penguin', b: 'Have a pet panda' },
  { a: 'Ride a horse', b: 'Ride a camel' },
  { a: 'Have a parrot that copies you', b: 'Have a monkey that copies you' },
  { a: 'Be a cat for a day', b: 'Be a dog for a day' },
  { a: 'Have a farm full of ducks', b: 'Have a farm full of goats' },
  { a: 'Swim with sea turtles', b: 'Swim with penguins' },
  { a: 'Have a pet owl', b: 'Have a pet fox' },
  { a: 'Talk to a whale', b: 'Talk to an elephant' },
  { a: 'Live with a family of meerkats', b: 'Live with a family of otters' },
  { a: 'Be able to jump like a kangaroo', b: 'Be able to climb like a monkey' },
  { a: 'Have a pet that glows in the dark', b: 'Have a pet that changes colour' },
  { a: 'Feed a baby giraffe', b: 'Feed a baby elephant' },
  { a: 'Ride a giant tortoise', b: 'Ride a friendly whale' },
  { a: 'Have a pet chameleon', b: 'Have a pet hedgehog' },
  { a: 'Watch pandas all day', b: 'Watch penguins all day' },
  { a: 'Have a tiny elephant as a pet', b: 'Have a giant hamster as a pet' },
  { a: 'Be best friends with a dolphin', b: 'Be best friends with a sloth' },
  { a: 'Have a garden full of butterflies', b: 'Have a garden full of fireflies' },
  { a: 'Play hide and seek in a huge house', b: 'Play hide and seek in a forest' },
  { a: 'Build the biggest pillow fort ever', b: 'Build the biggest block tower ever' },
  { a: 'Win a board game by luck', b: 'Win a board game by skill' },
  { a: 'Play a game where you are a pirate', b: 'Play a game where you are a wizard' },
  { a: 'Have a game night every Friday', b: 'Have a movie night every Friday' },
  { a: 'Play chess against a robot', b: 'Play cards against a robot' },
  { a: 'Build a rollercoaster in a game', b: 'Build a city in a game' },
  { a: 'Play a racing game', b: 'Play a cooking game' },
  { a: 'Have a treasure hunt in your house', b: 'Have a treasure hunt in a park' },
  { a: 'Play with a remote control car', b: 'Play with a flying drone' },
  { a: 'Be the best at card games', b: 'Be the best at board games' },
  { a: 'Play a game that lasts all day', b: 'Play ten tiny games in a day' },
  { a: 'Make up a brand new game together', b: 'Learn a game from another country' },
  { a: 'Have a game room full of puzzles', b: 'Have a game room full of toys' },
  { a: 'Sing in the shower every morning', b: 'Sing in the car every time you drive' },
  { a: 'Have a karaoke night every week', b: 'Have a dance party every week' },
  { a: 'Play the guitar', b: 'Play the piano' },
  { a: 'Listen to the same song on repeat all day', b: 'Listen to a new song every hour' },
  { a: 'Be in a band', b: 'Be in a choir' },
  { a: 'Have a song written about you', b: 'Have a dance made up about you' },
  { a: 'Play drums in the rain', b: 'Play the violin in the snow' },
  { a: 'Only listen to happy songs', b: 'Only listen to sleepy songs' },
  { a: 'Make music with pots and pans', b: 'Make music with your hands and feet' },
  { a: 'Sing a duet together', b: 'Dance a duet together' },
  { a: 'Have music play whenever you are happy', b: 'Have music play whenever you are sad' },
  { a: 'Watch a movie at the beach', b: 'Watch a movie in a treehouse' },
  { a: 'Be in a cartoon', b: 'Be in a movie' },
  { a: 'Have a movie marathon all night', b: 'Have a TV show marathon all day' },
  { a: 'Watch a funny movie', b: 'Watch an adventure movie' },
  { a: 'Be able to step into any movie', b: 'Be able to step into any book' },
  { a: 'Have a home cinema', b: 'Have a home library' },
  { a: 'Watch the same movie 100 times', b: 'Watch 100 different movies once' },
  { a: 'Direct a movie about your life', b: 'Write a book about your life' },
  { a: 'Watch movies on a boat', b: 'Watch movies in a castle' },
  { a: 'Have a popcorn machine that never stops', b: 'Have a lolly jar that never empties' },
  { a: 'Be the hero of a movie', b: 'Be the funny sidekick of a movie' },
  { a: 'Have no homework ever again', b: 'Have no tests ever again' },
  { a: 'Have a classroom on the beach', b: 'Have a classroom in a treehouse' },
  { a: 'Have a school pet', b: 'Have a school garden' },
  { a: 'Have lunch with your best friend every day', b: 'Have lunch in a different place every day' },
  { a: 'Have a teacher who is a robot', b: 'Have a teacher who is a wizard' },
  { a: 'Learn a language in one day', b: 'Learn an instrument in one day' },
  { a: 'Have a library with a slide', b: 'Have a library with a secret room' },
  { a: 'Have recess all day', b: 'Have art class all day' },
  { a: 'Have a school uniform made of pyjamas', b: 'Have a school uniform made of superhero costumes' },
  { a: 'Have a desk that is a beanbag', b: 'Have a desk that is a hammock' },
  { a: 'Have a school trip to the moon', b: 'Have a school trip to the bottom of the sea' },
  { a: 'Have it rain lollies once a week', b: 'Have it rain bubbles once a week' },
  { a: 'Have summer all year', b: 'Have winter all year' },
  { a: 'Play in the rain', b: 'Play in the snow' },
  { a: 'Have a rainbow appear every morning', b: 'Have a shooting star appear every night' },
  { a: 'Jump in every puddle', b: 'Slide down every snowy hill' },
  { a: 'Have a thunderstorm that plays music', b: 'Have a snowfall that smells like chocolate' },
  { a: 'Wear a raincoat made of flowers', b: 'Wear a snow suit made of marshmallows' },
  { a: 'Have spring flowers all year', b: 'Have autumn leaves all year' },
  { a: 'Build a snowman that comes to life', b: 'Build a sandcastle that never washes away' },
  { a: 'Watch a storm from a cosy window', b: 'Watch a sunset from a cosy window' },
  { a: 'Dance in a summer shower', b: 'Dance in a winter snowfall' },
  { a: 'Have a garden that blooms in winter', b: 'Have a garden that glows in summer' },
  { a: 'Catch snowflakes on your tongue', b: 'Catch raindrops on your tongue' },
  { a: 'Have hair that changes colour with your mood', b: 'Have eyes that change colour with your mood' },
  { a: 'Have a nose that honks like a clown horn', b: 'Have ears that wiggle on their own' },
  { a: 'Have toes that glow in the dark', b: 'Have fingers that sparkle in the sun' },
  { a: 'Sneeze glitter', b: 'Sneeze bubbles' },
  { a: 'Have a voice like a robot', b: 'Have a voice like a cartoon character' },
  { a: 'Have feet that are always bouncy', b: 'Have hands that are always warm' },
  { a: 'Have a laugh that sounds like a giggle', b: 'Have a laugh that sounds like a snort' },
  { a: 'Turn blue when you are cold', b: 'Turn orange when you are hot' },
  { a: 'Have a tummy that rumbles like thunder', b: 'Have a tummy that gurgles like a stream' },
  { a: 'Be able to wiggle your ears', b: 'Be able to wiggle your nose' },
  { a: 'Have breath that smells like strawberries', b: 'Have breath that smells like mint' },
  { a: 'Have a hiccup that sounds like a squeak', b: 'Have a hiccup that sounds like a honk' },
  { a: 'Have hands that are always a little bit sticky', b: 'Have feet that are always a little bit sandy' },
  { a: 'Have a blanket fort movie night every week', b: 'Have a stargazing night every week' },
  { a: 'Share a giant blanket', b: 'Share a giant beanbag' },
  { a: 'Make hot chocolate together', b: 'Make lemonade together' },
  { a: 'Read the same book at the same time', b: 'Watch the same show at the same time' },
  { a: 'Build a puzzle together', b: 'Paint a picture together' },
  { a: 'Have a slow morning together', b: 'Have a lazy afternoon together' },
  { a: 'Wear matching pyjamas', b: 'Wear matching hoodies' },
  { a: 'Have a cosy cabin in the woods', b: 'Have a cosy cottage by the sea' },
  { a: 'Bake cookies together', b: 'Bake a cake together' },
  { a: 'Have a secret treehouse just for you two', b: 'Have a secret hideout just for you two' },
  { a: 'Watch clouds and name the shapes', b: 'Watch stars and name the constellations' },
  { a: 'Have a picnic in the rain', b: 'Have a picnic in the snow' },
  { a: 'Write a story together', b: 'Draw a comic together' },
  { a: 'Be an astronaut', b: 'Be a deep sea diver' },
  { a: 'Be a famous singer', b: 'Be a famous actor' },
  { a: 'Own a bakery', b: 'Own a bookshop' },
  { a: 'Be a vet', b: 'Be a zookeeper' },
  { a: 'Invent a new flavour of ice cream', b: 'Invent a new board game' },
  { a: 'Be a pilot', b: 'Be a train driver' },
  { a: 'Own a farm', b: 'Own a beach cafe' },
  { a: 'Be a scientist who studies stars', b: 'Be a scientist who studies the sea' },
  { a: 'Write a bestselling book', b: 'Make a bestselling song' },
  { a: 'Build a sandcastle as tall as a house', b: 'Build a sandcastle as wide as a car' },
  { a: 'Find a message in a bottle', b: 'Find a pearl in a shell' },
  { a: 'Collect shells all day', b: 'Collect sea glass all day' },
  { a: 'Have a beach day every weekend', b: 'Have a pool day every weekend' },
  { a: 'Swim in a rock pool', b: 'Swim in a lagoon' },
  { a: 'Have a pet crab', b: 'Have a pet seahorse' },
  { a: 'Sail a boat', b: 'Paddle a kayak' },
  { a: 'Have a sandcastle competition', b: 'Have a beach volleyball competition' },
  { a: 'Watch the waves for an hour', b: 'Listen to the waves for an hour' },
  { a: 'Have a beach picnic', b: 'Have a beach bonfire' },
  { a: 'Find a starfish', b: 'Find a sand dollar' },
  { a: 'Name a star', b: 'Name a planet' },
  { a: 'Have a pet alien', b: 'Have a robot friend from space' },
  { a: 'Walk on the moon', b: 'Float in a space station' },
  { a: 'See a shooting star every night', b: 'See the northern lights every night' },
  { a: 'Have a rocket in your backyard', b: 'Have a telescope on your roof' },
  { a: 'Eat dinner on the moon', b: 'Eat breakfast on Mars' },
  { a: 'Have a space suit that glows', b: 'Have a space suit that changes colour' },
  { a: 'Count the stars until you fall asleep', b: 'Count the clouds until you fall asleep' },
  { a: 'Visit a planet made of candy', b: 'Visit a planet made of ice cream' },
  { a: 'Play soccer in the rain', b: 'Play basketball in the sun' },
  { a: 'Be amazing at swimming', b: 'Be amazing at running' },
  { a: 'Score the winning goal', b: 'Save the winning goal' },
  { a: 'Play tennis', b: 'Play badminton' },
  { a: 'Ride a bike up a hill', b: 'Ride a bike down a hill' },
  { a: 'Do a cartwheel', b: 'Do a handstand' },
  { a: 'Play football with a puppy', b: 'Play frisbee with a puppy' },
  { a: 'Have a race on scooters', b: 'Have a race on skateboards' },
  { a: 'Learn to surf', b: 'Learn to skateboard' },
  { a: 'Dance in the kitchen while cooking', b: 'Dance in the garden while watering plants' },
  { a: 'Perform on a big stage', b: 'Perform in a tiny cafe' },
  { a: 'Learn ballet', b: 'Learn hip hop' },
  { a: 'Dance with a partner', b: 'Dance with a group' },
  { a: 'Have a dance-off', b: 'Have a sing-off' },
  { a: 'Dance under fairy lights', b: 'Dance under a disco ball' },
  { a: 'Perform a magic trick', b: 'Perform a comedy act' },
  { a: 'Draw a portrait of each other', b: 'Draw a comic about each other' },
  { a: 'Paint a mural on a wall', b: 'Paint a tiny picture in a locket' },
  { a: 'Build a model rocket', b: 'Build a model castle' },
  { a: 'Make a clay pot', b: 'Make a paper aeroplane that actually flies far' },
  { a: 'Make a scrapbook of your year', b: 'Make a photo album of your year' },
  { a: 'Draw with chalk on the footpath', b: 'Draw with crayons on a giant poster' },
  { a: 'Build a birdhouse', b: 'Build a fairy house' },
  { a: 'Make a friendship bracelet', b: 'Make a friendship necklace' },
  { a: 'Design your dream house', b: 'Design your dream treehouse' },
  { a: 'Read a mystery book', b: 'Read a fantasy book' },
  { a: 'Read under a tree', b: 'Read in a hammock' },
  { a: 'Have a book that reads itself to you', b: 'Have a book that changes its ending' },
  { a: 'Be a character in a fairy tale', b: 'Be a character in a space adventure' },
  { a: 'Read a book by torchlight', b: 'Read a book by candlelight' },
  { a: 'Write a poem together', b: 'Write a song together' },
  { a: 'Read the same book twice', b: 'Read two different books and swap' },
  { a: 'Jump in puddles wearing gumboots', b: 'Jump in puddles wearing bare feet' },
  { a: 'Watch the rain from a window seat', b: 'Watch the rain from a porch swing' },
  { a: 'Have a rainy day movie marathon', b: 'Have a rainy day baking marathon' },
  { a: 'Make paper boats and race them in a puddle', b: 'Make paper planes and race them in the wind' },
  { a: 'Listen to rain on a tin roof', b: 'Listen to rain on a tent' },
  { a: 'Have an umbrella that is huge', b: 'Have an umbrella that is tiny' },
  { a: 'Splash in a puddle on purpose', b: 'Step over every puddle carefully' },
  { a: 'Build a snow fort', b: 'Build a snow family' },
  { a: 'Have a snowball fight', b: 'Have a snowman building contest' },
  { a: 'Drink hot chocolate by a fire', b: 'Drink hot chocolate in a snow fort' },
  { a: 'Wear a scarf as long as a skipping rope', b: 'Wear a hat as tall as a tower' },
  { a: 'Go ice skating', b: 'Go sledding' },
  { a: 'Make a snow angel', b: 'Make a snow star' },
  { a: 'Have a winter picnic', b: 'Have a winter campfire' },
  { a: 'Feed chickens', b: 'Feed ducks' },
  { a: 'Pick apples from a tree', b: 'Pick strawberries from a garden' },
  { a: 'Ride a tractor', b: 'Ride a pony' },
  { a: 'Have a vegetable garden', b: 'Have a flower garden' },
  { a: 'Have a treehouse in an apple tree', b: 'Have a treehouse in a gum tree' },
  { a: 'Watch a sunrise on a farm', b: 'Watch a sunset on a farm' },
  { a: 'Have a picnic in a meadow', b: 'Have a picnic in an orchard' },
  { a: 'Plant a tree together', b: 'Plant a flower together' },
  { a: 'Chase butterflies in a field', b: 'Chase fireflies at dusk' },
  { a: 'Live in a lighthouse', b: 'Live in a windmill' },
  { a: 'Have a house with a slide instead of stairs', b: 'Have a house with a fire pole instead of stairs' },
  { a: 'Live above a bakery', b: 'Live above a bookshop' },
  { a: 'Have a secret room in your house', b: 'Have a secret garden in your house' },
  { a: 'Live in a city that never sleeps', b: 'Live in a village that always naps' },
  { a: 'Have a balcony full of plants', b: 'Have a balcony full of fairy lights' },
  { a: 'Have a house on wheels', b: 'Have a house on a hill' },
  { a: 'Live next door to a zoo', b: 'Live next door to a theme park' },
  { a: 'Have a bedroom that looks like a forest', b: 'Have a bedroom that looks like the ocean' },
  { a: 'Live in a house made of glass', b: 'Live in a house made of stone' },
  { a: 'Have a front door that is round', b: 'Have a front door that is shaped like a heart' },
  { a: 'Have a robot that does your homework', b: 'Have a robot that makes your bed' },
  { a: 'Have a robot dog', b: 'Have a robot cat' },
  { a: 'Have a phone that never runs out of battery', b: 'Have a phone that never cracks' },
  { a: 'Have a watch that tells you the weather', b: 'Have a watch that tells you jokes' },
  { a: 'Have a computer that talks to you', b: 'Have a computer that draws for you' },
  { a: 'Have a robot that tells stories', b: 'Have a robot that sings songs' },
  { a: 'Have a flying car', b: 'Have a car that turns into a boat' },
  { a: 'Have a hoverboard', b: 'Have a jetpack' },
  { a: 'Have a robot butler', b: 'Have a robot chef' },
  { a: 'Visit the time of dinosaurs', b: 'Visit the time of knights and castles' },
  { a: 'Meet your grandparents as kids', b: 'Meet yourself as a grown up' },
  { a: 'Go back to your first day of school', b: 'Go forward to your last day of school' },
  { a: 'Live in the past for a day', b: 'Live in the future for a day' },
  { a: 'Have a photo from 100 years ago', b: 'Have a photo from 100 years in the future' },
  { a: 'Talk to someone from 500 years ago', b: 'Talk to someone from 500 years in the future' },
  { a: 'Have a time machine that only goes backwards', b: 'Have a time machine that only goes forwards' },
  { a: 'Have your birthday every month', b: 'Have Christmas every month' },
  { a: 'Have a birthday party on the beach', b: 'Have a birthday party in a treehouse' },
  { a: 'Get a giant cake', b: 'Get a hundred tiny cupcakes' },
  { a: 'Open one present a day for a month', b: 'Open all your presents at once' },
  { a: 'Have a Halloween party', b: 'Have a New Year party' },
  { a: 'Dress up as a superhero for your birthday', b: 'Dress up as a wizard for your birthday' },
  { a: 'Have a birthday treasure hunt', b: 'Have a birthday picnic' },
  { a: 'Have a holiday that lasts a month', b: 'Have twelve tiny holidays in a year' },
  { a: 'Celebrate your birthday on a boat', b: 'Celebrate your birthday on a train' },
  { a: 'Have a cake with a hundred candles', b: 'Have a cake shaped like your favourite animal' },
  { a: 'Get a surprise party', b: 'Throw a surprise party' },
  { a: 'Wake up to birdsong', b: 'Wake up to your favourite song' },
  { a: 'Have breakfast in bed', b: 'Have breakfast on the balcony' },
  { a: 'Have a morning swim', b: 'Have a morning walk' },
  { a: 'Stay up late to watch the stars', b: 'Wake up early to watch the sunrise' },
  { a: 'Have a bedtime story read to you', b: 'Have a lullaby sung to you' },
  { a: 'Sleep in a hammock', b: 'Sleep in a tent' },
  { a: 'Have a dream that comes true', b: 'Have a dream you can choose' },
  { a: 'Wear pyjamas all day', b: 'Wear a onesie all day' },
  { a: 'Have a midnight snack', b: 'Have a midnight stargazing trip' },
  { a: 'Have a pillow fight every night', b: 'Have a tickle fight every night' },
  { a: 'Fall asleep to the sound of rain', b: 'Fall asleep to the sound of waves' },
  { a: 'Sleep in a treehouse for a night', b: 'Sleep in a tent under the stars for a night' },
  { a: 'Have a picnic on a rooftop', b: 'Have a picnic on a boat' },
];

// --- Pure helpers ---

// FNV-1a hash, kept for other date-keyed lookups (same idea as Our
// Word). Question picking no longer uses it — see pickQuestionForDate.
export function hashString(str) {
  var hash = 0x811c9dc5;
  for (var i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

// The day's question, from a 'YYYY-MM-DD' key. The list holds a full
// year of questions (365), and the day's index is the day number
// modulo the list length — so consecutive days walk through the list
// in order and no question repeats within any year.
export function pickQuestionForDate(dateKey) {
  var index = dayNumber(dateKey) % QUESTIONS.length;
  return { index: index, a: QUESTIONS[index].a, b: QUESTIONS[index].b };
}

// Today's date in Perth, as YYYY-MM-DD.
export function perthToday(now) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Perth',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now || new Date());
}

var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// '2026-12-02' -> '2 Dec 2026'.
export function formatDateKey(dateKey) {
  var parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  var month = MONTHS[Number(parts[1]) - 1];
  if (!month) return dateKey;
  return Number(parts[2]) + ' ' + month + ' ' + parts[0];
}

// Whole days since the epoch, for streak maths.
export function dayNumber(dateKey) {
  var parts = dateKey.split('-');
  return Math.floor(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])) / 86400000);
}

// 'YYYY-MM-DD' for a day number.
export function dateKeyForDayNumber(n) {
  var d = new Date(n * 86400000);
  var month = String(d.getUTCMonth() + 1).padStart(2, '0');
  var day = String(d.getUTCDate()).padStart(2, '0');
  return d.getUTCFullYear() + '-' + month + '-' + day;
}

export function defaultState() {
  return { days: {} };
}

// A state read from the server (or local storage) may be missing
// fields or hold junk; fill the gaps so the page never breaks. Only
// the last MAX_STORED_DAYS days are kept.
export function normalizeState(raw, today) {
  var state = defaultState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return state;
  if (!raw.days || typeof raw.days !== 'object' || Array.isArray(raw.days)) return state;
  var keys = Object.keys(raw.days).sort();
  var cutoff = today ? dateKeyForDayNumber(dayNumber(today) - MAX_STORED_DAYS) : null;
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    if (cutoff && key < cutoff) continue;
    var entry = raw.days[key];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    var clean = {};
    for (var j = 0; j < 2; j++) {
      var person = j === 0 ? 'Alex' : 'Chloe';
      if (entry[person] === 'a' || entry[person] === 'b') clean[person] = entry[person];
    }
    if (Object.keys(clean).length > 0) state.days[key] = clean;
  }
  return state;
}

// One day's picks, or null when nobody has picked yet.
export function dayEntry(state, dateKey) {
  if (!state || !state.days) return null;
  var entry = state.days[dateKey];
  return entry && typeof entry === 'object' ? entry : null;
}

export function hasPicked(entry, person) {
  return Boolean(entry && (entry[person] === 'a' || entry[person] === 'b'));
}

export function bothPicked(entry) {
  return hasPicked(entry, 'Alex') && hasPicked(entry, 'Chloe');
}

// True when both picked the same option.
export function isMatch(entry) {
  return bothPicked(entry) && entry.Alex === entry.Chloe;
}

// How many days in total ended in a match.
export function totalMatches(state) {
  if (!state || !state.days) return 0;
  var count = 0;
  for (var key in state.days) {
    if (isMatch(state.days[key])) count += 1;
  }
  return count;
}

// Consecutive matched days, counting back from today. If today is
// not a completed match yet, the streak starts from yesterday —
// today's unanswered question does not break it.
export function matchStreak(state, todayKey) {
  if (!state || !state.days) return 0;
  var n = dayNumber(todayKey);
  var entry = dayEntry(state, todayKey);
  if (!isMatch(entry)) n -= 1;
  var streak = 0;
  while (true) {
    var key = dateKeyForDayNumber(n);
    if (!isMatch(dayEntry(state, key))) break;
    streak += 1;
    n -= 1;
  }
  return streak;
}

// Past days with picks, newest first, skipping today, up to `count`.
export function historyEntries(state, todayKey, count) {
  if (!state || !state.days) return [];
  var limit = typeof count === 'number' ? count : HISTORY_DAYS;
  var keys = Object.keys(state.days).filter(function (k) { return k < todayKey; }).sort().reverse();
  var out = [];
  for (var i = 0; i < keys.length && out.length < limit; i++) {
    out.push({ date: keys[i], entry: state.days[keys[i]] });
  }
  return out;
}

// Friendly line for today's picks so far.
export function pickedLine(entry, user, today) {
  var other = user === 'Alex' ? 'Chloe' : 'Alex';
  if (!entry) return 'Nobody has picked yet today — be the first!';
  if (hasPicked(entry, user) && !hasPicked(entry, other)) {
    return 'You picked — now waiting for ' + other + '…';
  }
  if (!hasPicked(entry, user) && hasPicked(entry, other)) {
    return other + ' already picked — your turn!';
  }
  if (bothPicked(entry)) {
    return isMatch(entry)
      ? 'You matched! Great minds think alike 💛'
      : 'Opposites today — you picked differently!';
  }
  return 'Nobody has picked yet today — be the first!';
}

// --- Page wiring (browser only) ---

if (typeof document !== 'undefined') {
  (function () {
    var questionEl = document.getElementById('wyrQuestion');
    var dateEl = document.getElementById('wyrDate');
    var optionA = document.getElementById('wyrOptionA');
    var optionB = document.getElementById('wyrOptionB');
    var statusEl = document.getElementById('wyrStatus');
    var revealEl = document.getElementById('wyrReveal');
    var historyEl = document.getElementById('wyrHistory');
    var matchesEl = document.getElementById('wyrMatches');
    var streakEl = document.getElementById('wyrStreak');
    var tokenEl = document.getElementById('wyrTokens');
    var noteEl = document.getElementById('previewNote');
    var confettiEl = document.getElementById('wyrConfetti');

    var user = 'Unknown';
    try { user = localStorage.getItem('charlotte-user') || 'Unknown'; } catch (e) {}
    user = (user === 'Alex' || user === 'Chloe' || user === 'dev') ? user : 'Unknown';
    var other = user === 'Alex' ? 'Chloe' : user === 'Chloe' ? 'Alex' : 'the other one';

    var today = perthToday();
    var question = pickQuestionForDate(today);
    var state = defaultState();
    // Last-known first: the saved picks paint immediately (the
    // question itself is computed locally), then the live fetch
    // refreshes them. The panel never sits on "Loading…".
    var localState = loadLocal();
    if (localState) state = localState;
    var offlineNoteEl = document.getElementById('wyrOfflineNote');
    var demoMode = false;
    var tokenBalance = 0;
    render();

    function saveLocal() {
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(state)); } catch (e) {}
    }

    function loadLocal() {
      try {
        var raw = localStorage.getItem(LOCAL_KEY);
        return raw ? normalizeState(JSON.parse(raw), today) : null;
      } catch (e) {
        return null;
      }
    }

    function burstConfetti() {
      if (!confettiEl) return;
      var emojis = ['💛', '✨', '💛', '🎉', '💛', '✨'];
      for (var i = 0; i < 24; i++) {
        var s = document.createElement('span');
        s.textContent = emojis[i % emojis.length];
        s.style.left = Math.random() * 100 + '%';
        s.style.animationDuration = (1.6 + Math.random() * 1.4) + 's';
        s.style.fontSize = (0.9 + Math.random() * 0.9) + 'rem';
        confettiEl.appendChild(s);
        setTimeout(function (el) { el.remove(); }.bind(null, s), 3200);
      }
    }

    function render() {
      if (statusEl) statusEl.classList.remove('is-loading');
      if (dateEl) dateEl.textContent = formatDateKey(today);
      if (questionEl) questionEl.textContent = 'Would you rather…';
      var entry = dayEntry(state, today);
      var mine = entry ? entry[user] : null;
      var theirs = entry && user !== 'Unknown' ? entry[other] : null;

      if (optionA) {
        optionA.querySelector('.wyr-option-text').textContent = question.a;
        optionA.disabled = Boolean(mine) || user === 'Unknown';
        optionA.classList.toggle('picked', mine === 'a');
        optionA.classList.toggle('revealed-match', Boolean(mine === 'a' && theirs === 'a'));
      }
      if (optionB) {
        optionB.querySelector('.wyr-option-text').textContent = question.b;
        optionB.disabled = Boolean(mine) || user === 'Unknown';
        optionB.classList.toggle('picked', mine === 'b');
        optionB.classList.toggle('revealed-match', Boolean(mine === 'b' && theirs === 'b'));
      }

      if (matchesEl) matchesEl.textContent = totalMatches(state);
      if (streakEl) streakEl.textContent = matchStreak(state, today);
      if (tokenEl) tokenEl.textContent = tokenBalance;

      if (statusEl) {
        statusEl.textContent = user === 'Unknown'
          ? 'Sign in to pick — the question is waiting for both of you.'
          : pickedLine(entry, user, today);
      }

      if (revealEl) {
        if (bothPicked(entry)) {
          var matched = isMatch(entry);
          revealEl.style.display = 'block';
          revealEl.innerHTML = '';
          var title = document.createElement('p');
          title.className = 'wyr-reveal-title';
          title.textContent = matched ? 'You matched! 💛' : 'Opposites today!';
          revealEl.appendChild(title);
          var line = document.createElement('p');
          line.className = 'wyr-reveal-line';
          var pickText = function (choice) { return choice === 'a' ? question.a : question.b; };
          line.textContent = matched
            ? 'You both picked “' + pickText(entry.Alex) + '” — great minds! +2 tokens each 🪙'
            : 'Alex picked “' + pickText(entry.Alex) + '” · Chloe picked “' + pickText(entry.Chloe) + '”';
          revealEl.appendChild(line);
        } else {
          revealEl.style.display = 'none';
          revealEl.innerHTML = '';
        }
      }

      if (historyEl) {
        historyEl.innerHTML = '';
        var past = historyEntries(state, today, HISTORY_DAYS);
        if (past.length === 0) {
          var empty = document.createElement('p');
          empty.className = 'wyr-history-empty';
          empty.textContent = 'No past questions yet — come back tomorrow to see how you did.';
          historyEl.appendChild(empty);
        } else {
          past.forEach(function (item) {
            var row = document.createElement('div');
            row.className = 'wyr-history-row';
            var q = pickQuestionForDate(item.date);
            var mark = document.createElement('span');
            mark.className = 'wyr-history-mark';
            mark.textContent = isMatch(item.entry) ? '💛' : '↔️';
            row.appendChild(mark);
            var body = document.createElement('div');
            body.className = 'wyr-history-body';
            var d = document.createElement('p');
            d.className = 'wyr-history-date';
            d.textContent = formatDateKey(item.date) + (isMatch(item.entry) ? ' · matched!' : ' · opposites');
            body.appendChild(d);
            var qq = document.createElement('p');
            qq.className = 'wyr-history-q';
            qq.textContent = q.a + '  OR  ' + q.b;
            body.appendChild(qq);
            var picks = document.createElement('p');
            picks.className = 'wyr-history-picks';
            picks.textContent = 'Alex: ' + (item.entry.Alex ? (item.entry.Alex === 'a' ? q.a : q.b) : '—') +
              ' · Chloe: ' + (item.entry.Chloe ? (item.entry.Chloe === 'a' ? q.a : q.b) : '—');
            body.appendChild(picks);
            row.appendChild(body);
            historyEl.appendChild(row);
          });
        }
      }
    }

    function setStatus(text) {
      if (statusEl) statusEl.textContent = text || '';
    }

    function awardMatchTokens() {
      if (demoMode || user === 'Unknown') return;
      var flag = AWARD_KEY + today;
      try {
        if (localStorage.getItem(flag)) return;
      } catch (e) { return; }
      fetch('/api/question-room', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'playful-award', user: user, amount: MATCH_TOKENS })
      })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j && j.state) {
            tokenBalance = j.state.tokens[user] || 0;
            if (tokenEl) tokenEl.textContent = tokenBalance;
            try { localStorage.setItem(flag, '1'); } catch (e) {}
          }
        })
        .catch(function () { /* The flag stays unset, so it retries next load. */ });
    }

    function afterPick() {
      var entry = dayEntry(state, today);
      render();
      if (isMatch(entry)) {
        burstConfetti();
        awardMatchTokens();
      }
    }

    function loadTokens() {
      if (user === 'Unknown') return;
      // Shares the token badge's playful-state fetch (and the saved
      // balance) so this page does not fetch it a second time.
      var LK = (typeof window !== 'undefined' && window.ChloeLastKnown) || null;
      if (LK) {
        LK.loadJson('/api/question-room?view=playful-state', 'playful-tokens', {
          onData: function (state) {
            tokenBalance = (state.tokens && state.tokens[user]) || 0;
            if (tokenEl) tokenEl.textContent = tokenBalance;
          },
          onOffline: function () {}
        });
        return;
      }
      fetch('/api/question-room?view=playful-state', { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (s) {
          tokenBalance = (s.tokens && s.tokens[user]) || 0;
          if (tokenEl) tokenEl.textContent = tokenBalance;
        })
        .catch(function () {});
    }

    async function loadState() {
      try {
        var res = await fetch('/api/would-you-rather', { credentials: 'same-origin' });
        if (!res.ok) throw new Error('Would-you-rather API unavailable (' + res.status + ')');
        var data = await res.json();
        if (data.error) throw new Error(data.error);
        state = normalizeState(data, today);
        saveLocal();
        demoMode = false;
        if (offlineNoteEl) offlineNoteEl.hidden = true;
        if (noteEl) noteEl.style.display = 'none';
      } catch (e) {
        // Previews have no GitHub token, so the shared game cannot
        // load there: fall back to a per-device game so the page still
        // works to try out, and say so plainly.
        // A failed refresh on the live site is not a preview: keep
        // the saved game and say the refresh failed, instead of
        // dropping into per-device demo mode and losing shared picks.
        // Previews never reach the shared game, so a saved demo
        // game there stays in demo mode; only the live site keeps
        // its saved shared picks when a refresh fails.
        var isPreview = Boolean(window.__couplesPreviewBypass);
        if (localState && !isPreview) {
          state = localState;
          if (offlineNoteEl) offlineNoteEl.hidden = false;
        } else {
          demoMode = true;
          state = defaultState();
          if (noteEl) noteEl.style.display = 'block';
        }
      }
      render();
      // A match completed on the other person's device still earns
      // this person's tokens when they next open the page.
      if (!demoMode && isMatch(dayEntry(state, today))) awardMatchTokens();
    }

    async function pick(choice) {
      if (user === 'Unknown') {
        setStatus('Sign in to pick — the question is waiting for both of you.');
        return;
      }
      var entry = dayEntry(state, today);
      if (hasPicked(entry, user)) {
        setStatus('You already picked today — come back tomorrow for a new question.');
        return;
      }
      if (optionA) optionA.disabled = true;
      if (optionB) optionB.disabled = true;
      setStatus('Saving your pick…');
      if (demoMode) {
        if (!state.days[today]) state.days[today] = {};
        state.days[today][user] = choice;
        saveLocal();
        afterPick();
        setStatus(pickedLine(dayEntry(state, today), user, today) + ' (Saved on this device only — the shared game lives on the live site.)');
        return;
      }
      try {
        var res = await fetch('/api/would-you-rather', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'pick', user: user, choice: choice })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) throw new Error(data.error || 'Could not save your pick');
        state = normalizeState(data, today);
        saveLocal();
        afterPick();
        setStatus(pickedLine(dayEntry(state, today), user, today));
      } catch (e) {
        setStatus(e.message || 'Could not save your pick — try again.');
        render();
      }
    }

    if (optionA) optionA.addEventListener('click', function () { pick('a'); });
    if (optionB) optionB.addEventListener('click', function () { pick('b'); });

    loadTokens();
    loadState();
  })();
}
