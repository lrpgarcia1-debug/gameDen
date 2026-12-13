-- WARNING: drops and rebuilds the whole gameden database.
DROP DATABASE IF EXISTS gameden;
CREATE DATABASE gameden;
USE gameden;

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(30) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,   -- bcrypt hash, never the plain password
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE games (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(150) NOT NULL,
  creators VARCHAR(300) NOT NULL,
  publisher VARCHAR(150),
  cover_url VARCHAR(500),
  description TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- one rating per user per game (re-rating updates it)
CREATE TABLE reviews (
  id INT AUTO_INCREMENT PRIMARY KEY,
  game_id INT NOT NULL,
  user_id INT NOT NULL,
  rating TINYINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY one_per_user (game_id, user_id),
  FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- each user's own game list (public to read, owner-only to edit)
CREATE TABLE my_games (
  user_id INT NOT NULL,
  game_id INT NOT NULL,
  status ENUM('want to play','playing','completed') DEFAULT 'want to play',
  PRIMARY KEY (user_id, game_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
);

CREATE TABLE messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(120) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO games (title, creators, publisher, description) VALUES
('Celeste','Maddy Thorson, Noel Berry, Amora B, Lena Raine','Maddy Makes Games','A climbing platformer about anxiety and perseverance.'),
('Hades','Greg Kasavin, Amir Shabazz, Jen Zee, Darren Korb','Supergiant Games','A roguelike dungeon crawler through the Greek underworld.'),
('Stardew Valley','Eric Barone (ConcernedApe)','Chucklefish','Farm, befriend townsfolk, and rebuild a valley.'),
('Hollow Knight','Ari Gibson, William Pellen, Christopher Larkin','Team Cherry','A hand-drawn metroidvania in a fallen insect kingdom.'),
('Outer Wilds','Alex Beachum, Loan Verneau, Andrew Prahlow','Annapurna Interactive','A space mystery stuck in a 22-minute time loop.'),
('Disco Elysium','Robert Kurvitz, Aleksander Rostov, Helen Hindpere','ZA/UM','A detective RPG driven entirely by dialogue.'),
('Hi-Fi Rush','Shinji Mikami, John Johanas','Bethesda Softworks','A rhythm-action brawler.'),
('Return of the Obra Dinn','Lucas Pope','3909 LLC','A one-bit insurance-investigation mystery.'),
('Undertale','Toby Fox','Toby Fox','An RPG where nobody has to die.'),
('Journey','Jenova Chen, Kellee Santiago, Austin Wintory','Sony Computer Entertainment','A wordless desert pilgrimage.');

-- seed account that cannot log in ('!' is not a valid bcrypt hash); gives the leaderboard starting data
INSERT INTO users (id, username, password_hash) VALUES (1, 'gameden_critic', '!');
INSERT INTO reviews (game_id, user_id, rating) VALUES
(1,1,5),(2,1,5),(3,1,5),(4,1,5),(5,1,5),(6,1,4),(7,1,4),(8,1,3),(9,1,4),(10,1,3);

-- cover art for the seed games
UPDATE games SET cover_url='/covers/celeste.svg' WHERE title='Celeste';
UPDATE games SET cover_url='/covers/hades.svg' WHERE title='Hades';
UPDATE games SET cover_url='/covers/stardew-valley.svg' WHERE title='Stardew Valley';
UPDATE games SET cover_url='/covers/hollow-knight.svg' WHERE title='Hollow Knight';
UPDATE games SET cover_url='/covers/outer-wilds.svg' WHERE title='Outer Wilds';
UPDATE games SET cover_url='/covers/disco-elysium.svg' WHERE title='Disco Elysium';
UPDATE games SET cover_url='/covers/hi-fi-rush.svg' WHERE title='Hi-Fi Rush';
UPDATE games SET cover_url='/covers/obra-dinn.svg' WHERE title='Return of the Obra Dinn';
UPDATE games SET cover_url='/covers/undertale.svg' WHERE title='Undertale';
UPDATE games SET cover_url='/covers/journey.svg' WHERE title='Journey';
