CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  -- free study hours per day, Monday to Sunday
  free_hours VARCHAR(100) NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  course VARCHAR(100) NOT NULL,
  type ENUM('assignment','exam') NOT NULL,
  title VARCHAR(150) NOT NULL,
  due_date DATE NOT NULL,
  est_hours DECIMAL(5,1) NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sessions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  task_id INT NOT NULL,
  date DATE NOT NULL,
  hours DECIMAL(4,1) NOT NULL,
  status ENUM('planned','done','missed') NOT NULL DEFAULT 'planned',
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);