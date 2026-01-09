const express = require('express');
const session = require('express-session');
const path = require('path');
const fs = require("fs").promises;
const cookieParser = require("cookie-parser");


const app = express();
const PORT = 3000;

// Directorio DATA (JSON)
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "usuarios.json");
const DATA_FILE_SESIONES = path.join(DATA_DIR, "productos.json");

// Motor de vistas EJS
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// Archivos estáticos
app.use(express.static(path.join(__dirname, "public")));

// Leer datos de formularios
app.use(express.urlencoded({ extended: true }));

// Configuración de sesiones
app.use(session({
    secret: "cookie_secreta",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, maxAge: 1000 * 60 * 60 } // 1 hora
}));

// Middleware para control de tiempo de respuesta
app.use((req, res, next) => {
    const ms = 10000; // 10 segundos
    const timer = setTimeout(() => {
        if (!res.headersSent) {
            console.warn("Tiempo de espera agotado");
            res.status(408).send("Tiempo de espera agotado");
        }
    }, ms);

    res.once("finish", () => clearTimeout(timer));
    res.once("close", () => clearTimeout(timer));

    next();
});


// MIDDLEWARE DE AUTENTICACIÓN

function requiereAuth(req, res, next) {
    if (req.session.user) return next();
    res.redirect("/login");
}

// MIDDLEWARE DE COOKIES
app.use(cookieParser());

app.use((req, res, next) => {
    res.locals.tema = req.cookies.tema || "claro";
    next();
});

// -----------------------------
// RUTA INICIO
// -----------------------------
app.get("/", (req, res) => {

    res.render("index");
});

// -----------------------------
// RUTA GET REGISTRO
// -----------------------------
app.get("/registro", (req, res) => {
    res.render("registro", { errores: [], datos: {} });
});

// -----------------------------
// RUTA POST REGISTRO
// -----------------------------
app.post("/registro", async (req, res) => {
    const { nombre, email, edad, ciudad, intereses, usuario, password } = req.body;
    let errores = [];

    // Validaciones
    if (!nombre || nombre.trim() === "") errores.push("El nombre es obligatorio");
    if (!email || !email.includes("@") || !email.includes(".")) errores.push("El email es obligatorio y debe ser válido");
    if (!edad || isNaN(edad) || Number(edad) <= 0) errores.push("La edad debe ser un número mayor que 0");
    if (!usuario || usuario.trim() === "") errores.push("El usuario es obligatorio");
    if (!password || password.trim() === "") errores.push("La contraseña es obligatoria");

    if (errores.length > 0) {
        return res.render("registro", { errores, datos: req.body });
    }

    // Guardar usuario
    try {
        await fs.mkdir(DATA_DIR, { recursive: true });

        let usuarios = [];
        try {
            const contenido = await fs.readFile(DATA_FILE, "utf-8");
            usuarios = contenido ? JSON.parse(contenido) : [];
        } catch {
            usuarios = [];
        }

        usuarios.push({
            nombre,
            email,
            edad,
            ciudad,
            intereses: Array.isArray(intereses) ? intereses : [intereses],
            usuario,
            password
        });

        await fs.writeFile(DATA_FILE, JSON.stringify(usuarios, null, 2), "utf-8");

        res.send(`
        <!DOCTYPE html>
        <html lang="es">
        <head>
        <meta charset="UTF-8">
        <link rel="stylesheet" href="/css/styles.css">
        </head>
        <body class="${req.cookies.tema || 'claro'}">

        <h2 class="mensaje_exito">Registro completado</h2>
        <a href="/" >Volver al inicio</a>

        </body>
        </html>
        `);


        } catch (error) {
        console.error("Error guardando usuario:", error);
        res.status(500).send("Error interno del servidor");
    }
});

// -----------------------------
// RUTA GET LOGIN
// -----------------------------
app.get("/login", (req, res) => {
    res.render("login", { error: null });
});

// -----------------------------
// RUTA POST LOGIN
// -----------------------------
app.post("/login", async (req, res) => {
    const { usuario, password } = req.body;

    try {
        // Leer usuarios desde JSON
        const contenido = await fs.readFile(DATA_FILE, "utf-8");
        const usuarios = contenido ? JSON.parse(contenido) : [];

        // Buscar el usuario
        const usuarioEncontrado = usuarios.find(
            u => u.usuario === usuario && u.password === password
        );

        if (!usuarioEncontrado) {
            // Usuario incorrecto → devolvemos login con error y salimos
            return res.render("login", { error: "Usuario o contraseña incorrectos" });
        }

        // Usuario correcto → guardamos sesión con sus datos
        req.session.user = {
            nombre: usuarioEncontrado.nombre,
            email: usuarioEncontrado.email,
            edad: usuarioEncontrado.edad,
            ciudad: usuarioEncontrado.ciudad,
            intereses: usuarioEncontrado.intereses
        };

        // Redirigimos al perfil
        return res.redirect("/perfil");

    } catch (error) {
        console.error("Error leyendo login.json:", error);
        // Enviar error solo si no se ha enviado ya respuesta
        if (!res.headersSent) {
            res.status(500).send("Error interno del servidor");
        }
    }
});


// -----------------------------
// RUTA GET PERFIL
// -----------------------------
app.get("/perfil", requiereAuth, (req, res) => {

    if (!req.session.user) return res.redirect("/login");

    res.render("perfil", { user: req.session.user });
});

// -----------------------------
// RUTA POST LOGOUT
// -----------------------------
app.post("/logout", (req, res) => {
    req.session.destroy(err => {
        if (err) {
            console.error(err);
            return res.status(500).send("No se pudo cerrar la sesión");
        }
        res.redirect("/");
    });
});

// -----------------------------
// RUTA GET PREFERENCIAS (COOKIES)
// -----------------------------
app.get("/preferencias", (req, res) => {
    const tema = req.cookies.tema || "claro";
    res.render("preferencias", { tema });
});


// -----------------------------
// RUTA POST PREFERENCIAS (COOKIES)
// -----------------------------

app.post("/preferencias", (req, res) => {
    const { tema } = req.body;
    res.cookie("tema", tema,
        { httpOnly: true, maxAge: 1000 * 60 * 60 * 24 * 7 });
    res.redirect("/preferencias");
});


// -----------------------------
// RUTA GET SESIONES
// -----------------------------

app.get("/sesiones", async (req, res) => {
    try {
        // Leer sesiones desde el archivo productos.json
        const data = await fs.readFile(DATA_FILE_SESIONES, 'utf-8');
        const sesiones = JSON.parse(data).sesiones;
        res.render("sesiones", { sesiones });
    } catch (err) {
        console.error("Error leyendo productos.json", err);
        res.status(500).send("Error interno del servidor");
    }
});


// -----------------------------
// RUTA POST Añadir al carrito
// -----------------------------
app.post("/anyadir-al-carrito", (req, res) => {
    console.log("Datos recibidos en POST /añadir-al-carrito:", req.body);

    const { id } = req.body;

    // Verificamos si el carrito ya existe en la sesión
    if (!req.session.carrito) {
        req.session.carrito = [];
    }

    fs.readFile(DATA_FILE_SESIONES, "utf-8")
        .then((data) => {
            const productos = JSON.parse(data).sesiones;
            const producto = productos.find(sesion => sesion.id === parseInt(id));

            if (producto) {
                // Buscar si el producto ya está en el carrito
                const productoEnCarrito = req.session.carrito.find(item => item.id === producto.id);

                if (productoEnCarrito) {
                    // Si ya existe, aumentamos la cantidad
                    productoEnCarrito.unidades += 1;
                } else {
                    // Si no existe, lo añadimos con una cantidad de 1
                    req.session.carrito.push({
                        ...producto,
                        unidades: 1
                    });
                }
            }
            // Redirigimos a carrito
            res.redirect("/carrito");
        })
        .catch((err) => {
            console.error("Error leyendo productos.json", err);
            res.status(500).send("Error interno del servidor");
        });
});

// -----------------------------
// RUTA GET CARRITO
// -----------------------------
app.get("/carrito", (req, res) => {
    const carrito = req.session.carrito || [];
    res.render("carrito", { carrito });
});


// -----------------------------
// RUTA POST Vaciar Carrito
// -----------------------------

app.post("/vaciar-carrito", (req, res) => {

    req.session.carrito = [];

    res.redirect("/carrito"); 
});

// -----------------------------
// RUTA POST Eliminar del Carrito
// -----------------------------
app.post("/eliminar-del-carrito", (req, res) => {
    const { id } = req.body; // Obtenemos el ID del producto a eliminar

    // Verificamos si el carrito ya existe en la sesión
    if (req.session.carrito) {
        // Filtramos el carrito para eliminar el producto con ese ID
        req.session.carrito = req.session.carrito.filter(producto => producto.id !== parseInt(id));
    }

    res.redirect("/carrito"); // Redirigimos al carrito actualizado
});

// -----------------------------
// RUTA POST Procesar pago
// -----------------------------

app.post('/procesar-compra', (req, res) => {
    res.send(` 
    <!DOCTYPE html>
    <html lang="es">
    <head>
        <meta charset="UTF-8">
        <link rel="stylesheet" href="/css/styles.css">
        <title>Compra Exitosa</title>
    </head>
    <body class="${req.cookies.tema || 'claro'}">
        <h2 class="mensaje_exito">Pago completado con éxito</h2>
        <a href="/">Volver al inicio</a>
    </body>
    </html>
    `);
});

// -----------------------------
// LANZAR EL SERVIDOR
// -----------------------------
app.listen(PORT, () => {
    console.log(`Servidor web escuchando en http://localhost:${PORT}`);
});
