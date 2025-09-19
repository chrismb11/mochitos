const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'tu_clave_secreta_aqui';

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Configuración de SQLite
const db = new sqlite3.Database(':memory:'); // Usamos base de datos en memoria para simplificar

// Inicializar la base de datos
db.serialize(() => {
  // Tabla de usuarios
  db.run(`CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    name TEXT NOT NULL
  )`);

  // Tabla de configuración de la pareja
  db.run(`CREATE TABLE couple_config (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user1_id INTEGER,
    user2_id INTEGER,
    start_date TEXT NOT NULL,
    meet_date TEXT,
    banner_url TEXT,
    FOREIGN KEY (user1_id) REFERENCES users (id),
    FOREIGN KEY (user2_id) REFERENCES users (id)
  )`);

  // Tabla de álbumes
  db.run(`CREATE TABLE albums (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users (id)
  )`);

  // Tabla de fotos
  db.run(`CREATE TABLE photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    album_id INTEGER,
    image_url TEXT NOT NULL,
    uploaded_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (album_id) REFERENCES albums (id) ON DELETE CASCADE,
    FOREIGN KEY (uploaded_by) REFERENCES users (id)
  )`);

  // Insertar usuarios de ejemplo
  const salt = bcrypt.genSaltSync(10);
  const password1 = bcrypt.hashSync("Lionelmesi10_", salt);
  const password2 = bcrypt.hashSync("claratormoshuget", salt);
  
  db.run(`INSERT INTO users (email, password, name) VALUES (?, ?, ?)`, 
    ["christian.martinezbx@gmail.com", password1, "Christian"]);
  db.run(`INSERT INTO users (email, password, name) VALUES (?, ?, ?)`, 
    ["claratormoshuget@gmail.com", password2, "Clara"]);

  // Insertar configuración de ejemplo
  db.run(`INSERT INTO couple_config (user1_id, user2_id, start_date, meet_date) VALUES (?, ?, ?, ?)`,
    [1, 2, "2025-08-02", "2025-12-25"]);
});

// Middleware de autenticación
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.sendStatus(401);
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.sendStatus(403);
    }
    req.user = user;
    next();
  });
};

// Rutas de autenticación
app.post('/api/login', (req, res) => {
  const { email, password } = req.body;

  db.get('SELECT * FROM users WHERE email = ?', [email], (err, user) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    if (!user || !bcrypt.compareSync(password, user.password)) {
      return res.status(401).json({ error: 'Credenciales incorrectas' });
    }

    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET);
    res.json({ token, user: { id: user.id, email: user.email, name: user.name } });
  });
});

// Ruta para obtener la configuración de la pareja
app.get('/api/couple-config', authenticateToken, (req, res) => {
  db.get(`SELECT * FROM couple_config WHERE user1_id = ? OR user2_id = ?`, 
    [req.user.id, req.user.id], (err, config) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(config);
  });
});

// Ruta para actualizar la fecha de encuentro
app.put('/api/meet-date', authenticateToken, (req, res) => {
  const { meet_date } = req.body;

  db.run(`UPDATE couple_config SET meet_date = ? WHERE user1_id = ? OR user2_id = ?`,
    [meet_date, req.user.id, req.user.id], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ message: 'Fecha actualizada correctamente' });
  });
});

// Ruta para obtener álbumes
app.get('/api/albums', authenticateToken, (req, res) => {
  db.all(`SELECT a.*, COUNT(p.id) as photo_count 
          FROM albums a 
          LEFT JOIN photos p ON a.id = p.album_id 
          GROUP BY a.id`, (err, albums) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(albums);
  });
});

// Ruta para crear un álbum
app.post('/api/albums', authenticateToken, (req, res) => {
  const { title } = req.body;

  db.run(`INSERT INTO albums (title, created_by) VALUES (?, ?)`,
    [title, req.user.id], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ id: this.lastID, title, created_by: req.user.id });
  });
});

// Ruta para obtener fotos de un álbum
app.get('/api/albums/:id/photos', authenticateToken, (req, res) => {
  const { id } = req.params;

  db.all(`SELECT * FROM photos WHERE album_id = ?`, [id], (err, photos) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(photos);
  });
});

// Ruta para subir fotos (simplificada - en producción usarías un servicio de almacenamiento)
app.post('/api/albums/:id/photos', authenticateToken, (req, res) => {
  const { id } = req.params;
  const { image_url } = req.body; // En una app real, subirías el archivo

  db.run(`INSERT INTO photos (album_id, image_url, uploaded_by) VALUES (?, ?, ?)`,
    [id, image_url, req.user.id], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ id: this.lastID, image_url, album_id: id });
  });
});

app.listen(PORT, () => {
  console.log(`Servidor corriendo en puerto ${PORT}`);
});