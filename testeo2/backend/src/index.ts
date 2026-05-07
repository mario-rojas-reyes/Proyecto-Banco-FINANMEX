import express, { Request, Response } from 'express';
import cors from 'cors';
import { PoolConnection } from 'mysql2/promise';
import { pool } from './db/mysql'; // Make sure the path is correct
import multer from 'multer';
import path from 'path';
import bcrypt from 'bcrypt';
import crypto from 'crypto'; // Added for tokens
import { sendTransferReceipt, sendPasswordResetEmail } from './utils/emailSender'; // Added sendPasswordResetEmail
import transferenciasRoutes from './transferencias'; // Make sure the path is correct
import fs from 'fs';
import axios from 'axios'; // <--- OBLIGATORIO PARA ENVIAR DINERO A NOVA CAPITAL

const app = express();

// --- Middlewares ---
app.use(cors());
app.use(express.json());
// Serve static files (if you need to serve PDFs directly or upload images)
app.use('/uploads', express.static('/home/uploads'));
// Serve static files from the 'recibos' folder inside 'uploads'
app.use('/recibos', express.static('/home/uploads/recibos'));

// --- Multer Configuration (for file upload in registration) ---
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    // Create the 'uploads/' directory if it doesn't exist
    const uploadDir = path.join(__dirname, '../uploads');
    fs.mkdirSync(uploadDir, { recursive: true }); // Ensure directory exists
    cb(null, uploadDir); // Save in the 'uploads' folder relative to the backend root
  },
  filename: (req, file, cb) => {
    // Generate a unique filename with timestamp
    cb(null, Date.now() + path.extname(file.originalname));
  },
});
const upload = multer({ storage });

// --- Authentication, Registration, and Reset Routes ---

// Endpoint de Login (MODIFICADO para mensajes específicos)
app.post('/api/login', async (req: Request, res: Response) => {
  const { email, password } = req.body;
  const MAX_ATTEMPTS = 3; // Maximum allowed failed attempts
  const LOCKOUT_DURATION_MINUTES = 15; // Lockout time in minutes

  console.log(`Intento de login para: ${email}`);
  try {
    // --- Query to get user data, including attempt/lockout status ---
    const [rows]: any = await pool.query(
      `SELECT u.USU_ID, u.USU_Correo, u.USU_Contrasena, u.ROL_ID,
              u.USU_PasswordAttempts, u.USU_AccountLocked, u.USU_LockoutTimestamp,
              r.ROL_Nombre
       FROM usuarios u
       INNER JOIN roles r ON u.ROL_ID = r.ROL_ID
       WHERE u.USU_Correo = ? LIMIT 1`,
      [email]
    );

    // --- User Not Found ---
    if (rows.length === 0) {
      console.log(`Login fallido: Usuario ${email} no encontrado.`);
      // Generic message if the user doesn't exist
      return res.status(401).json({ success: false, message: 'Correo o contraseña incorrectos.' });
    }

    const user = rows[0];

    // --- Lockout Check ---
    if (user.USU_AccountLocked) {
      const lockoutTime = user.USU_LockoutTimestamp
        ? new Date(user.USU_LockoutTimestamp).getTime()
        : 0;
      const now = Date.now();
      const lockoutDurationMs = LOCKOUT_DURATION_MINUTES * 60 * 1000;

      if (now < lockoutTime + lockoutDurationMs) {
        // Still locked
        const remainingMinutes = Math.ceil((lockoutTime + lockoutDurationMs - now) / (60 * 1000));
        console.log(`Login fallido: Cuenta ${email} bloqueada. ${remainingMinutes} min restantes.`);
        // Specific lockout message
        return res
          .status(403)
          .json({
            success: false,
            message: `Cuenta bloqueada temporalmente. Intenta de nuevo en ${remainingMinutes} minutos.`,
          });
      } else {
        // Lockout ended: Reset counter and state before proceeding
        console.log(`Fin de bloqueo para ${email}. Reseteando intentos.`);
        await pool.query(
          `UPDATE usuarios SET USU_PasswordAttempts = 0, USU_AccountLocked = FALSE, USU_LockoutTimestamp = NULL WHERE USU_ID = ?`,
          [user.USU_ID]
        );
        user.USU_PasswordAttempts = 0; // Update local object as well
        user.USU_AccountLocked = false;
      }
    }
    // --- End Lockout Check ---

    console.log(`Usuario encontrado: ${user.USU_Correo}, Rol: ${user.ROL_Nombre}`);

    // --- Verify Hashed Password ---
    // Ensure user.USU_Contrasena is not null or undefined before comparing
    const passwordMatch = user.USU_Contrasena
      ? await bcrypt.compare(password, user.USU_Contrasena)
      : false;

    // --- Incorrect Password Handling ---
    if (!passwordMatch) {
      const newAttempts = (user.USU_PasswordAttempts || 0) + 1;
      console.log(
        `Login fallido: Contraseña incorrecta para ${email}. Intento ${newAttempts}/${MAX_ATTEMPTS}.`
      );

      if (newAttempts >= MAX_ATTEMPTS) {
        // Lock account
        await pool.query(
          `UPDATE usuarios SET USU_PasswordAttempts = ?, USU_AccountLocked = TRUE, USU_LockoutTimestamp = CURRENT_TIMESTAMP WHERE USU_ID = ?`,
          [newAttempts, user.USU_ID]
        );
        console.log(`Cuenta ${email} bloqueada por ${LOCKOUT_DURATION_MINUTES} minutos.`);
        // Specific message upon locking
        return res
          .status(403)
          .json({
            success: false,
            message: `Cuenta bloqueada por ${LOCKOUT_DURATION_MINUTES} minutos debido a ${MAX_ATTEMPTS} intentos fallidos.`,
          });
      } else {
        // Increment counter and provide feedback on remaining attempts
        await pool.query(`UPDATE usuarios SET USU_PasswordAttempts = ? WHERE USU_ID = ?`, [
          newAttempts,
          user.USU_ID,
        ]);
        // Specific message for failed attempt
        const remainingAttempts = MAX_ATTEMPTS - newAttempts;
        return res
          .status(401)
          .json({
            success: false,
            message: `Contraseña incorrecta. Te quedan ${remainingAttempts} ${
              remainingAttempts === 1 ? 'intento' : 'intentos'
            }.`,
          });
      }
    }

    // --- Login Successful ---
    // Reset attempts only if there were previous failed attempts
    if (user.USU_PasswordAttempts > 0) {
      await pool.query(
        `UPDATE usuarios SET USU_PasswordAttempts = 0, USU_AccountLocked = FALSE, USU_LockoutTimestamp = NULL WHERE USU_ID = ?`,
        [user.USU_ID]
      );
    }

    console.log(`Login exitoso para ${email}.`);
    // --- Return Success Response ---
    res.json({
      success: true,
      token: `fake-jwt-token-for-user-${user.USU_ID}`, // Replace with actual JWT if implemented
      user: {
        id: user.USU_ID,
        email: user.USU_Correo,
        role: user.ROL_Nombre,
      },
    });
  } catch (error) {
    console.error('Error grave en /api/login:', error);
    res
      .status(500)
      .json({ success: false, message: 'Error interno del servidor durante el login.' });
  }
});

const TIPO_CUENTA_DEBITO = 1;
// Client Registration Endpoint
app.post(
  '/api/register',
  upload.fields([
    { name: 'ine', maxCount: 1 },
    { name: 'domicilio', maxCount: 1 },
  ]),
  async (req: Request, res: Response) => {
    console.log('Received POST request /api/register');
    const {
      nombre,
      apellidoPaterno,
      apellidoMaterno,
      email,
      telefono,
      password,
      nacimiento,
      curp,
    } = req.body;

    // Basic validation of required fields
    if (!nombre || !apellidoPaterno || !email || !password || !curp || !telefono) {
      console.error('Registration error: Missing required fields.');
      return res.status(400).json({ success: false, message: 'Faltan campos requeridos' });
    }

    let connection: PoolConnection | null = null; // Declare with explicit type and initial value
    try {
      connection = await pool.getConnection(); // Get a connection from the pool
      await connection.beginTransaction(); // Start transaction

      const files = req.files as { ine?: Express.Multer.File[]; domicilio?: Express.Multer.File[] };
      // Save the RELATIVE path to the server where the file was saved
      const ineFile = files?.ine?.[0]?.path
        ? path.relative(path.join(__dirname, '..', '..'), files.ine[0].path).replace(/\\/g, '/')
        : null;
      const domicilioFile = files?.domicilio?.[0]?.path
        ? path
            .relative(path.join(__dirname, '..', '..'), files.domicilio[0].path)
            .replace(/\\/g, '/')
        : null;

      console.log('INE file relative path:', ineFile);
      console.log('Domicilio file relative path:', domicilioFile);

      // Hash the password before saving
      const saltRounds = 10; // Cost factor for bcrypt
      const hashedPassword = await bcrypt.hash(password, saltRounds);

      // --- Insert into usuarios table ---
      const [userResult]: any = await connection.query(
        `INSERT INTO usuarios (USU_Correo, USU_Contrasena, ROL_ID)
             VALUES (?, ?, 3)`, // ROL_ID = 3 for Client
        [email, hashedPassword]
      );
      const userId = userResult.insertId; // Get the ID of the newly created user
      console.log(`User created with ID: ${userId}`);

      const  [profileResult]: any = await connection.query(
        `INSERT INTO perfiles (PEC_Nombre, PEC_ApellidoPat, PEC_ApellidoMat, PEC_Tel, PEC_Nacimiento, PEC_CURP, PEC_INE, PEC_Domicilio, USU_ID)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          nombre,
          apellidoPaterno,
          apellidoMaterno || null, // Allow null maternal surname
          telefono,
          nacimiento || null, // Allow null birth date
          curp,
          ineFile, // Save relative INE file path
          domicilioFile, // Save relative address proof file path
          userId, // Link profile to the created user
        ]
      );
      const profileId = profileResult.insertId;
      console.log(`Profile created with ID: ${profileId} for user ID: ${userId}`);

      await connection.query(
        `INSERT INTO cuentas_bancarias
            (CUB_Saldo, PEC_ID, TIC_ID, CUB_NumeroTarjeta, CUB_FechaExpiracion, CUB_CVV)
            VALUES (?, ?, ?, fn_generar_numero_tarjeta(), LAST_DAY(CURRENT_DATE + INTERVAL 4 YEAR), LPAD(FLOOR(100+(RAND()*900)),3,'0'))`,
        [
          0.00, // Saldo inicial
          profileId, // Usamos el ID del perfil recién creado
          TIPO_CUENTA_DEBITO, // Tipo: Tarjeta de Débito (ID=1)
        ]
      );
      console.log(`Debit Card account created for profile ID: ${profileId}`);

      await connection.commit(); // Confirm transaction if everything went well
      res
        .status(201)
        .json({ success: true, message: 'Usuario, perfil y Tarjeta creado correctamente', userId: userId });
    } catch (error: any) {
      console.error('Detailed error registering user:', error);
      if (connection) {
        await connection.rollback(); // Rollback transaction in case of error
        console.log('Transaction rolled back due to error.');
      }

      let friendlyMessage = 'Error al registrar usuario';
      // Specific message for duplicate emails/CURP
      if (error.code === 'ER_DUP_ENTRY') {
        if (error.sqlMessage?.includes('USU_Correo')) {
          friendlyMessage = 'El correo electrónico ya está registrado.';
        } else if (error.sqlMessage?.includes('PEC_CURP')) {
          friendlyMessage = 'El CURP ya está registrado.';
        }
      }
      // Ensure not to send error.message in production
      res
        .status(500)
        .json({ success: false, message: friendlyMessage /*, error: error.message */ });
    } finally {
      if (connection) {
        connection.release(); // Release connection back to the pool
        console.log('DB Connection released.');
      }
    }
  }
);

// --- NUEVO: Endpoint para ver usuarios con tarjetas (Test) ---
app.get('/api/test/usuarios-completo', async (req: Request, res: Response) => {
  try {
    const [rows]: any = await pool.query(`
      SELECT 
        u.USU_ID, 
        u.USU_Correo,
        r.ROL_Nombre as Rol,
        CONCAT(p.PEC_Nombre, ' ', p.PEC_ApellidoPat) as Nombre,
        cb.CUB_NumeroTarjeta as Tarjeta,
        cb.CUB_Saldo as Saldo
      FROM usuarios u
      LEFT JOIN roles r ON u.ROL_ID = r.ROL_ID
      LEFT JOIN perfiles p ON u.USU_ID = p.USU_ID
      LEFT JOIN cuentas_bancarias cb ON p.PEC_ID = cb.PEC_ID
      ORDER BY u.USU_ID ASC
    `);
    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener usuarios completos' });
  }
});

// --- NEW Endpoint: Request password reset ---
app.post('/api/password-reset/request', async (req: Request, res: Response) => {
  const { email } = req.body;
  const TOKEN_EXPIRY_MINUTES = 5;

  if (!email) {
    return res.status(400).json({ success: false, message: 'Correo electrónico requerido.' });
  }

  try {
    // 1. Find user by email
    const [rows]: any = await pool.query(
      `SELECT USU_ID FROM usuarios WHERE USU_Correo = ? LIMIT 1`,
      [email]
    );

    // Always generic response, whether user exists or not (for security)
    if (rows.length > 0) {
      const userId = rows[0].USU_ID;

      // 2. Generate secure token
      const resetToken = crypto.randomBytes(32).toString('hex');
      // 3. Hash the token before saving
      const hashedToken = await bcrypt.hash(resetToken, 10); // Use same salt rounds as login/register
      // 4. Calculate expiration date
      const expiryDate = new Date();
      expiryDate.setMinutes(expiryDate.getMinutes() + TOKEN_EXPIRY_MINUTES);

      // 5. Save token HASH and expiration in DB
      await pool.query(
        `UPDATE usuarios SET USU_ResetToken = ?, USU_ResetTokenExpiry = ? WHERE USU_ID = ?`,
        [hashedToken, expiryDate, userId]
      );

      // 6. Build frontend reset link
      // !! ADJUST PORT IF YOUR FRONTEND RUNS ELSEWHERE !!
      const resetLink = `http://localhost:4200/restablecer-contrasena?token=${resetToken}`;

      // 7. Send email (do not wait for it to finish)
      sendPasswordResetEmail(email, resetLink)
        .then(() => console.log(`Reset email sent (or simulated) to ${email}`))
        .catch((err) => console.error(`Error trying to send reset email to ${email}:`, err));
    } else {
      console.log(`Reset request for unregistered email: ${email}`);
    }

    // 8. Respond to frontend (generic response)
    res.json({
      success: true,
      message: 'Si tu correo está registrado, recibirás un enlace para restablecer tu contraseña.',
    });
  } catch (error) {
    console.error('Error in /api/password-reset/request:', error);
    // Generic response also in case of internal error
    res.json({
      success: true,
      message: 'Si tu correo está registrado, recibirás un enlace para restablecer tu contraseña.',
    });
    // Could use res.status(500) but generic is safer
  }
});

// --- NEW Endpoint: Confirm password reset ---
app.post('/api/password-reset/confirm', async (req: Request, res: Response) => {
  const { token, newPassword } = req.body;

  if (!token || !newPassword) {
    return res
      .status(400)
      .json({ success: false, message: 'Token y nueva contraseña son requeridos.' });
  }
  // Add length validation if desired
  if (newPassword.length < 6) {
    return res
      .status(400)
      .json({ success: false, message: 'La contraseña debe tener al menos 6 caracteres.' });
  }

  try {
    // IMPORTANT: This search is INEFFICIENT and NOT SECURE for production.
    // The correct way would be to find the user by email (which should be sent along with the token)
    // and then compare the received token with the saved hash.
    // Temporary solution (NOT RECOMMENDED FOR PRODUCTION):
    const [usersWithTokens]: any = await pool.query(
      `SELECT USU_ID, USU_ResetToken, USU_ResetTokenExpiry
             FROM usuarios
             WHERE USU_ResetToken IS NOT NULL AND USU_ResetTokenExpiry IS NOT NULL AND USU_ResetTokenExpiry > NOW()` // Pre-filter expired
    );

    let userFound = null;
    for (const user of usersWithTokens) {
      // Compare the received plain token with the saved hash
      const tokenMatch = await bcrypt.compare(token, user.USU_ResetToken);
      if (tokenMatch) {
        // Double-check expiration just in case
        const now = new Date();
        const expiryDate = new Date(user.USU_ResetTokenExpiry);
        if (now <= expiryDate) {
          userFound = user;
          break;
        } else {
          // Clean up expired token if not filtered earlier
          console.log(`Expired token found during comparison for user ${user.USU_ID}`);
          await pool.query(
            `UPDATE usuarios SET USU_ResetToken = NULL, USU_ResetTokenExpiry = NULL WHERE USU_ID = ?`,
            [user.USU_ID]
          );
        }
      }
    }

    // Validate token and expiration
    if (!userFound) {
      return res.status(400).json({ success: false, message: 'Token inválido o expirado.' });
    }

    // Hash the new password
    const saltRounds = 10;
    const hashedNewPassword = await bcrypt.hash(newPassword, saltRounds);

    // Update password and clear token/attempts/lockout
    await pool.query(
      `UPDATE usuarios
             SET USU_Contrasena = ?,
                 USU_ResetToken = NULL,
                 USU_ResetTokenExpiry = NULL,
                 USU_PasswordAttempts = 0,
                 USU_AccountLocked = FALSE,
                 USU_LockoutTimestamp = NULL
             WHERE USU_ID = ?`,
      [hashedNewPassword, userFound.USU_ID]
    );

    console.log(`Password successfully reset for user ID: ${userFound.USU_ID}`);
    res.json({ success: true, message: 'Contraseña actualizada correctamente.' });
  } catch (error) {
    console.error('Error in /api/password-reset/confirm:', error);
    res
      .status(500)
      .json({ success: false, message: 'Error interno al restablecer la contraseña.' });
  }
});


// --- NUEVO Endpoint: Obtener datos del perfil para pre-llenar formularios ---
app.get('/api/profile/:userId', async (req: Request, res: Response) => {
  const userId = req.params.userId;
  console.log(`GET /api/profile/${userId}`);
  
  if (!userId || !/^\d+$/.test(userId)) {
    return res.status(400).json({ success: false, message: 'ID de usuario inválido.' });
  }

  try {
    const [rows]: any = await pool.query(
      `SELECT 
         p.PEC_Nombre, p.PEC_ApellidoPat, p.PEC_ApellidoMat, 
         p.PEC_Tel, p.PEC_Nacimiento, p.PEC_CURP, 
         p.PEC_RFC, p.PEC_DireccionCompleta, p.PEC_IngresoMensual,
         u.USU_Correo
       FROM perfiles p
       JOIN usuarios u ON p.USU_ID = u.USU_ID
       WHERE p.USU_ID = ? LIMIT 1`,
      [userId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Perfil no encontrado.' });
    }

    // Combinar nombres
    const profile = rows[0];
    const nombreCompleto = [profile.PEC_Nombre, profile.PEC_ApellidoPat, profile.PEC_ApellidoMat]
      .filter(Boolean).join(' ');

    res.json({
      success: true,
      profile: {
        ...profile,
        nombreCompleto: nombreCompleto
      }
    });

  } catch (error) {
    console.error(`Error en GET /api/profile/${userId}:`, error);
    res.status(500).json({ success: false, message: 'Error interno del servidor.' });
  }
});


// Endpoint: Recibir solicitud de crédito
app.post('/api/credito/solicitar', async (req: Request, res: Response) => {
  console.log('POST /api/credito/solicitar', req.body);
  
  const {
    userId, rfc, direccion, ingresoMensual,
    referencia1Nombre, referencia1Tel, referencia1Parentesco,
    referencia2Nombre, referencia2Tel, referencia2Parentesco
  } = req.body;

  // --- Validaciones ---
  if (!userId || !rfc || !direccion || !ingresoMensual || !referencia1Nombre || !referencia1Tel || !referencia1Parentesco) {
    return res.status(400).json({ success: false, message: 'Faltan campos obligatorios para la solicitud.' });
  }
  if (parseFloat(ingresoMensual) <= 0) {
     return res.status(400).json({ success: false, message: 'El ingreso mensual debe ser mayor a cero.' });
  }

  // ------------------------------------------------------------------
  // ----- INICIO DE LA MEJORA (VALIDACIÓN DE 30 DÍAS) -----
  // ------------------------------------------------------------------
  try {
    // 1. ¿Tiene una línea de crédito ACTIVA?
    const [linea]:any = await pool.query(
        `SELECT LIC_ID FROM lineas_credito WHERE USU_ID = ? AND LIC_Estatus = 'ACTIVA' LIMIT 1`,
        [userId]
    );

    if (linea.length > 0) {
        return res.status(409).json({ 
            success: false, 
            message: 'Ya tienes una línea de crédito activa.' 
        });
    }

    // 2. Si no, ¿cuál es su solicitud MÁS RECIENTE?
    const [solicitud]:any = await pool.query(
        `SELECT SOL_Estatus, SOL_FechaDecision 
         FROM solicitudes_credito 
         WHERE USU_ID = ? 
         ORDER BY SOL_FechaSolicitud DESC 
         LIMIT 1`,
        [userId]
    );

    if (solicitud.length > 0) {
        const estatus = solicitud[0].SOL_Estatus;

        // 2a. Si está 'PENDIENTE'
        if (estatus === 'PENDIENTE') {
            return res.status(409).json({ 
                success: false, 
                message: 'Ya tienes una solicitud de crédito en proceso (Pendiente).' 
            });
        }

        // 2b. Si fue 'RECHAZADA', ¿ha esperado 30 días?
        if (estatus === 'RECHAZADA') {
            // Asegurarse de que SOL_FechaDecision no sea nulo
            if (solicitud[0].SOL_FechaDecision) {
                const fechaDecision = new Date(solicitud[0].SOL_FechaDecision).getTime();
                const hoy = new Date().getTime();
                const diasEspera = 30 * 24 * 60 * 60 * 1000; // 30 días en ms
                
                if (hoy < fechaDecision + diasEspera) {
                    // Aún no pasan los 30 días
                    const diasRestantes = Math.ceil((fechaDecision + diasEspera - hoy) / (1000 * 60 * 60 * 24));
                    return res.status(409).json({ 
                        success: false, 
                        message: `Tu última solicitud fue rechazada. Debes esperar ${diasRestantes} días más para volver a solicitar.` 
                    });
                }
            }
            // Si SÍ pasaron los 30 días (o si la fecha es nula por alguna razón), el código continúa.
        }
    }
    
    // 3. Si no tiene línea activa, ni solicitud pendiente, ni rechazo reciente, puede continuar.

  } catch(e: any) {
      console.error('Error en la validación de duplicados de crédito:', e);
      return res.status(500).json({ success: false, message: 'Error al verificar tu historial de solicitudes.', error: e.message });
  }
  // ----------------------------------------------------------------
  // ----- FIN DE LA MEJORA (VALIDACIÓN DE 30 DÍAS) -----
  // ----------------------------------------------------------------

  let connection: PoolConnection | null = null;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    // 1. Actualizar el perfil del usuario
    await connection.query(
      `UPDATE perfiles SET 
         PEC_RFC = ?, 
         PEC_DireccionCompleta = ?, 
         PEC_IngresoMensual = ?
       WHERE USU_ID = ?`,
      [rfc, direccion, parseFloat(ingresoMensual), userId]
    );

    // 2. Insertar la nueva solicitud de crédito
    const [result]: any = await connection.query(
      `INSERT INTO solicitudes_credito 
         (USU_ID, SOL_Estatus, 
          SOL_Ref1_Nombre, SOL_Ref1_Telefono, SOL_Ref1_Parentesco,
          SOL_Ref2_Nombre, SOL_Ref2_Telefono, SOL_Ref2_Parentesco) 
       VALUES (?, 'PENDIENTE', ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        referencia1Nombre, referencia1Tel, referencia1Parentesco,
        referencia2Nombre || null, referencia2Tel || null, referencia2Parentesco || null
      ]
    );

    await connection.commit();
    
    res.status(201).json({ 
      success: true, 
      message: 'Solicitud de crédito enviada exitosamente para revisión.',
      solicitudId: result.insertId 
    });

  } catch (error: any) {
    if (connection) await connection.rollback();
    console.error('Error en /api/credito/solicitar:', error);
    res.status(500).json({ success: false, message: 'Error interno al procesar la solicitud.', error: error.message });
  } finally {
    if (connection) connection.release();
  }
});

// --- NUEVO Endpoint: Obtener solicitudes PENDIENTES (para Ejecutivo/Admin) ---
app.get('/api/credito/solicitudes-pendientes', async (req: Request, res: Response) => {
  console.log('GET /api/credito/solicitudes-pendientes');
  
  try {
    const [rows]: any = await pool.query(
      `SELECT 
         s.SOL_ID, s.USU_ID, s.SOL_FechaSolicitud, s.SOL_Estatus,
         CONCAT(p.PEC_Nombre, ' ', p.PEC_ApellidoPat) AS nombreCliente,
         p.PEC_CURP, p.PEC_RFC, p.PEC_IngresoMensual,
         s.SOL_Ref1_Nombre, s.SOL_Ref1_Telefono, s.SOL_Ref1_Parentesco
       FROM solicitudes_credito s
       JOIN perfiles p ON s.USU_ID = p.USU_ID
       WHERE s.SOL_Estatus = 'PENDIENTE'
       ORDER BY s.SOL_FechaSolicitud ASC`
    );

    res.json({ success: true, solicitudes: rows });

  } catch (error: any) {
    console.error('Error en GET /api/credito/solicitudes-pendientes:', error);
    res.status(500).json({ success: false, message: 'Error interno al obtener solicitudes.' });
  }
});

// --- NUEVO Endpoint: APROBAR solicitud de crédito ---
app.post('/api/credito/aprobar/:id', async (req: Request, res: Response) => {
  const solicitudId = req.params.id;
  const { montoAprobado, tasaOrdinaria, notas } = req.body;
  
  console.log(`POST /api/credito/aprobar/${solicitudId}`);

  if (!solicitudId || !montoAprobado || !tasaOrdinaria) {
    return res.status(400).json({ success: false, message: 'Faltan datos (ID, monto, tasa).' });
  }

  try {
    const [result]: any = await pool.query(
      'CALL sp_aprobar_credito(?, ?, ?, ?)',
      [solicitudId, montoAprobado, tasaOrdinaria, notas || 'Aprobado por sistema']
    );

    res.json({ 
      success: true, 
      message: 'Solicitud APROBADA y línea de crédito creada.',
      newLineaCreditoId: result[0]?.[0]?.nueva_linea_credito_id 
    });

  } catch (error: any) {
    console.error(`Error en POST /api/credito/aprobar/${solicitudId}:`, error);
    // Capturar errores del SP (SQLSTATE 45XXX)
    const dbError = error?.sqlMessage || error?.message || 'Error en base de datos.';
    res.status(500).json({ success: false, message: dbError });
  }
});

// --- NUEVO Endpoint: RECHAZAR solicitud de crédito ---
app.post('/api/credito/rechazar/:id', async (req: Request, res: Response) => {
  const solicitudId = req.params.id;
  const { notas } = req.body;
  
  console.log(`POST /api/credito/rechazar/${solicitudId}`);

  if (!solicitudId) {
    return res.status(400).json({ success: false, message: 'Falta ID de solicitud.' });
  }
  if (!notas) {
     return res.status(400).json({ success: false, message: 'Se requiere una nota o motivo de rechazo.' });
  }

  try {
    await pool.query(
      'CALL sp_rechazar_credito(?, ?)',
      [solicitudId, notas]
    );
    res.json({ success: true, message: 'Solicitud RECHAZADA.' });

  } catch (error: any) {
    console.error(`Error en POST /api/credito/rechazar/${solicitudId}:`, error);
    const dbError = error?.sqlMessage || error?.message || 'Error en base de datos.';
    res.status(500).json({ success: false, message: dbError });
  }
});


// --- NUEVO Endpoint: Obtener el estatus crediticio del cliente (para notificaciones) ---
app.get('/api/credito/estatus/:userId', async (req: Request, res: Response) => {
  const userId = req.params.userId;
  console.log(`GET /api/credito/estatus/${userId}`);

  if (!userId || !/^\d+$/.test(userId)) {
    return res.status(400).json({ success: false, message: 'ID de usuario inválido.' });
  }

  try {
    // 1. ¿Tiene una línea de crédito ACTIVA? (Prioridad #1)
    const [linea]: any = await pool.query(
      `SELECT LIC_ID, LIC_LimiteCredito 
       FROM lineas_credito 
       WHERE USU_ID = ? AND LIC_Estatus = 'ACTIVA' 
       LIMIT 1`,
      [userId]
    );

    if (linea.length > 0) {
      // Sí tiene. ¿Es una aprobación reciente que no ha visto?
      const [notif]: any = await pool.query(
        `SELECT SOL_ID FROM solicitudes_credito 
         WHERE USU_ID = ? AND SOL_Estatus = 'APROBADA' AND SOL_NotificacionVista = 0 
         ORDER BY SOL_FechaDecision DESC LIMIT 1`,
        [userId]
      );

      const showPopup = notif.length > 0;
      if (showPopup) {
        // Marcarla como vista para no mostrar el pop-up de nuevo
        await pool.query('UPDATE solicitudes_credito SET SOL_NotificacionVista = 1 WHERE SOL_ID = ?', [notif[0].SOL_ID]);
      }
      
      return res.json({
        success: true,
        estatus: 'APROBADA',
        showNotification: showPopup, // true si es la primera vez que la ve
        limite: linea[0].LIC_LimiteCredito
      });
    }

    // 2. Si no tiene línea activa, ¿cuál es su solicitud más reciente?
    const [solicitud]: any = await pool.query(
      `SELECT SOL_ID, SOL_Estatus, SOL_NotasDecision, SOL_NotificacionVista 
       FROM solicitudes_credito 
       WHERE USU_ID = ? 
       ORDER BY SOL_FechaSolicitud DESC 
       LIMIT 1`,
      [userId]
    );

    if (solicitud.length > 0) {
      const estatus = solicitud[0].SOL_Estatus; // 'PENDIENTE' o 'RECHAZADA'
      const showPopup = (estatus === 'RECHAZADA' && solicitud[0].SOL_NotificacionVista === 0);

      if (showPopup) {
        // Marcarla como vista
        await pool.query('UPDATE solicitudes_credito SET SOL_NotificacionVista = 1 WHERE SOL_ID = ?', [solicitud[0].SOL_ID]);
      }

      return res.json({
        success: true,
        estatus: estatus, // PENDIENTE o RECHAZADA
        showNotification: showPopup,
        notas: solicitud[0].SOL_NotasDecision
      });
    }

    // 3. Si no tiene línea NI solicitudes, ¿califica para una oferta? (Nuestra regla de negocio)
    const [perfil]: any = await pool.query(
      'SELECT PEC_IngresoMensual FROM perfiles WHERE USU_ID = ? LIMIT 1',
      [userId]
    );
    
    const ingreso = parseFloat(perfil[0]?.PEC_IngresoMensual || '0');
    
    if (ingreso > 10000) { // <-- REGLA DE NEGOCIO: Ingreso > $10,000
      return res.json({
        success: true,
        estatus: 'OFERTA',
        showNotification: true, // Siempre mostrar la oferta si no la ha tomado
        montoSugerido: (ingreso * 4) // Ej: Oferta de 4 meses de sueldo
      });
    }

    // 4. Si nada de lo anterior, no tiene nada.
    return res.json({ success: true, estatus: 'NINGUNO', showNotification: false });

  } catch (error: any) {
    console.error(`Error en GET /api/credito/estatus/${userId}:`, error);
    res.status(500).json({ success: false, message: 'Error interno al obtener estatus crediticio.' });
  }
});

// --- NUEVO Endpoint: Obtener actividad reciente del ejecutivo ---
app.get('/api/actividad-reciente', async (req: Request, res: Response) => {
  console.log('GET /api/actividad-reciente');
  try {
    // Unir solicitudes con perfiles para obtener el nombre del cliente
    // Buscar todas las que NO estén pendientes y ordenar por fecha de decisión
    const [rows]: any = await pool.query(
      `SELECT 
         s.SOL_Estatus, s.SOL_FechaDecision, s.SOL_NotasDecision,
         CONCAT(p.PEC_Nombre, ' ', p.PEC_ApellidoPat) AS nombreCliente
       FROM solicitudes_credito s
       JOIN perfiles p ON s.USU_ID = p.USU_ID
       WHERE s.SOL_Estatus != 'PENDIENTE'
       ORDER BY s.SOL_FechaDecision DESC
       LIMIT 10` // Limitar a las 10 más recientes
    );
    res.json({ success: true, actividad: rows });
  } catch (error: any) {
    console.error('Error en GET /api/actividad-reciente:', error);
    res.status(500).json({ success: false, message: 'Error interno al obtener actividad.' });
  }
});

// --- Client General Information Routes ---
app.get('/api/dashboard/:userId', async (req: Request, res: Response) => {
  const userId = req.params.userId;
  console.log(`GET request /api/dashboard/${userId}`);
  try {
    const [rows]: any = await pool.query(
      `SELECT p.PEC_Nombre, p.PEC_ApellidoPat, COALESCE(SUM(cb.CUB_Saldo), 0) as saldoTotal
             FROM perfiles p
             LEFT JOIN cuentas_bancarias cb ON p.PEC_ID = cb.PEC_ID AND cb.CUB_Estatus = TRUE
             WHERE p.USU_ID = ?
             GROUP BY p.PEC_ID, p.PEC_Nombre, p.PEC_ApellidoPat LIMIT 1`,
      [userId]
    );
    if (rows.length === 0) {
      console.log(`Dashboard: Profile not found for USU_ID ${userId}`);
      return res.status(404).json({ success: false, message: 'Perfil de cliente no encontrado' });
    }
    const data = rows[0];
    res.json({
      success: true,
      nombreCompleto: `${data.PEC_Nombre} ${data.PEC_ApellidoPat}`,
      saldo: parseFloat(data.saldoTotal),
    });
  } catch (error) {
    console.error(`Error in GET /api/dashboard/${userId}:`, error);
    res.status(500).json({ success: false, message: 'Error interno del servidor' });
  }
});

// Endpoint for Employee Data (Manager/Admin)
app.get('/api/employee/:userId', async (req: Request, res: Response) => {
  const userId = req.params.userId;
  console.log(`GET request /api/employee/${userId}`);
  try {
    const [rows]: any = await pool.query(
      `SELECT EMP_Nombre, EMP_ApellidoPat, EMP_Puesto FROM empleados WHERE USU_ID = ? LIMIT 1`,
      [userId]
    );
    if (rows.length === 0) {
      console.log(`Employee not found for USU_ID ${userId}`);
      return res.status(404).json({ success: false, message: 'Empleado no encontrado' });
    }
    const employee = rows[0];
    res.json({
      success: true,
      nombre: `${employee.EMP_Nombre} ${employee.EMP_ApellidoPat}`,
      puesto: employee.EMP_Puesto,
    });
  } catch (error) {
    console.error(`Error in GET /api/employee/${userId}:`, error);
    res.status(500).json({ success: false, message: 'Error interno del servidor' });
  }
});

// --- Client Bank Account Routes ---
app.get('/api/cuentas', async (req: Request, res: Response) => {
  const userId = req.query.userId as string;
  console.log(`GET request /api/cuentas?userId=${userId}`);

  if (!userId || !/^\d+$/.test(userId)) {
    console.log('Error in /api/cuentas: invalid or missing userId.');
    return res
      .status(400)
      .json({ success: false, message: 'Parámetro userId inválido o faltante' });
  }
  try {
    const userIdNum = parseInt(userId, 10);
    const sql = `
          SELECT c.CUB_ID AS id, t.TIC_Nombre AS nombreTipoCuenta, c.CUB_NumeroTarjeta AS numeroTarjeta,
                 c.CUB_Saldo AS saldo, c.CUB_FechaAper AS fechaApertura, c.CUB_Estatus AS estatus,
                 p.PEC_Nombre AS nombreTitular, p.PEC_ApellidoPat AS apellidoPatTitular, p.PEC_ApellidoMat AS apellidoMatTitular
          FROM usuarios u JOIN perfiles p ON p.USU_ID = u.USU_ID JOIN cuentas_bancarias c ON c.PEC_ID = p.PEC_ID
          LEFT JOIN tipos_cuenta t ON t.TIC_ID = c.TIC_ID
          WHERE u.USU_ID = ? AND c.CUB_Estatus = TRUE ORDER BY c.CUB_ID;`;
    const [rows]: any = await pool.query(sql, [userIdNum]);
    console.log(`Accounts found for ${userId}: ${rows.length}`);
    const cuentas = rows.map((r: any) => {
      const esNomina = r.nombreTipoCuenta?.toLowerCase().includes('nómina');
      const alias = esNomina ? 'Tarjeta de Nómina' : 'Cuenta de Débito';
      const tipo = esNomina ? 'nomina' : 'debito';
      const numeroMascarado = r.numeroTarjeta
        ? `**** **** **** ${r.numeroTarjeta.slice(-4)}`
        : 'N/D';
      const titular = [r.nombreTitular, r.apellidoPatTitular, r.apellidoMatTitular]
        .filter(Boolean)
        .join(' ');

      return {
        id: Number(r.id),
        alias: alias,
        numero: numeroMascarado, // Masked number for display
        numeroTarjeta: r.numeroTarjeta, // Full number for internal operations
        saldo: Number(r.saldo ?? 0),
        moneda: 'MXN', // Fixed currency for now
        tipo: tipo,
        titular: titular || '---',
      };
    });
    return res.json(cuentas);
  } catch (error) {
    console.error(`Error in GET /api/cuentas?userId=${userId}:`, error);
    return res
      .status(500)
      .json({ success: false, message: 'Error interno del servidor al obtener cuentas' });
  }
});

// Obtener banco por CLABE (usa los 3 primeros dígitos)
app.get('/api/bancos/por-clabe/:clabe', async (req, res) => {
  try {
    const clabe = (req.params.clabe || '').replace(/\D+/g, '');
    if (clabe.length !== 18) {
      return res.status(400).json({ ok:false, msg:'CLABE inválida (18 dígitos)' });
    }
    const pref = clabe.slice(0,3);
    const [rows]: any = await pool.query(
      'SELECT BAN_Nombre AS banco FROM bancos WHERE BAN_Clave = ? LIMIT 1',
      [pref]
    );
    return res.json({ ok:true, banco: rows?.[0]?.banco || null });
  } catch (e:any) {
    return res.status(500).json({ ok:false, msg:e.message || 'Error' });
  }
});


// Detectar banco por tarjeta (regla local: 4242 => FINANMEX; si no, null o usar tabla bins)
// Detectar banco por tarjeta (interno -> FINANMEX; si no, buscar en bins)
app.get('/api/bancos/por-tarjeta/:tarjeta', async (req, res) => {
  try {
    const tarjeta = (req.params.tarjeta || '').replace(/\D+/g, '');
    if (tarjeta.length !== 16) {
      return res.status(400).json({ ok: false, msg: 'Tarjeta debe tener 16 dígitos' });
    }

    // 1) ¿Es una tarjeta interna activa?
    const [intRows]: any = await pool.query(
      'SELECT CUB_Estatus FROM cuentas_bancarias WHERE CUB_NumeroTarjeta = ? LIMIT 1',
      [tarjeta]
    );
    if (intRows?.[0]?.CUB_Estatus) {
      return res.json({ ok: true, banco: 'FINANMEX' });
    }

    // 2) Resolver por BIN 8/6
    const bin8 = tarjeta.slice(0, 8);
    const bin6 = tarjeta.slice(0, 6);
    const [rows]: any = await pool.query(
      `SELECT banco FROM bins
       WHERE BIN IN (?, ?)
       ORDER BY (CASE WHEN BIN = ? THEN 0 ELSE 1 END)
       LIMIT 1`,
      [bin8, bin6, bin8]
    );

    return res.json({ ok: true, banco: rows?.[0]?.banco || null });
  } catch (e: any) {
    return res.status(500).json({ ok: false, msg: e.message || 'Error' });
  }
});

// --- Transfer Routes ---
app.post('/api/transfer', async (req: Request, res: Response) => {
  console.log('Received POST /api/transfer. Body:', req.body);
  const { tarjetaOrigen, tarjetaDestino, cuentaOrigen, cuentaDestino, monto, concepto } =
    req.body || {};
  try {
    // === Utils CLABE (backend) ===
    function computeClabeCheckDigit(clabe17: string): number {
      const w = [3, 7, 1];
      let sum = 0;
      for (let i = 0; i < 17; i++) sum += Number(clabe17[i]) * w[i % 3];
      const mod = sum % 10;
      return (10 - mod) % 10;
    }
    function isValidClabe(clabe: string): boolean {
      const clean = (clabe || '').replace(/\D+/g, '');
      if (clean.length !== 18) return false;
      const expected = computeClabeCheckDigit(clean.slice(0, 17));
      return Number(clean[17]) === expected;
    }

    const montoNum = Number(monto);
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      console.error('Transfer error: Invalid amount:', monto);
      return res.status(400).json({ success: false, message: 'Monto inválido o no proporcionado' });
    }

    let tOrigen = '',
      tDestino = '';
    const rx16 = /^\d{16}$/; // Regex for 16-digit card

    if (tarjetaOrigen && tarjetaDestino) {
      console.log('Transfer mode: by card numbers.');
      tOrigen = tarjetaOrigen.toString().replace(/\s+/g, '');
      tDestino = tarjetaDestino.toString().replace(/\s+/g, '');
      if (!rx16.test(tOrigen) || !rx16.test(tDestino)) {
        console.error('Transfer error: Cards must have 16 digits.', { tOrigen, tDestino });
        return res
          .status(400)
          .json({ success: false, message: 'Los números de tarjeta deben tener 16 dígitos' });
      }
    } else if (cuentaOrigen && cuentaDestino) {
      console.log('Transfer mode: by internal IDs.');
      const idOrigen = Number(cuentaOrigen);
      const idDestino = Number(cuentaDestino);
      if (
        !Number.isFinite(idOrigen) ||
        idOrigen <= 0 ||
        !Number.isFinite(idDestino) ||
        idDestino <= 0
      ) {
        console.error('Transfer error: Invalid internal IDs.', { idOrigen, idDestino });
        return res
          .status(400)
          .json({ success: false, message: 'IDs de cuenta origen/destino inválidos' });
      }

      const [rows]: any = await pool.query(
        `SELECT
                   MAX(CASE WHEN CUB_ID = ? THEN CUB_NumeroTarjeta END) AS origen,
                   MAX(CASE WHEN CUB_ID = ? THEN CUB_NumeroTarjeta END) AS destino
                 FROM cuentas_bancarias
                 WHERE CUB_ID IN (?, ?) AND CUB_Estatus = TRUE`,
        [idOrigen, idDestino, idOrigen, idDestino]
      );
      tOrigen = rows?.[0]?.origen || '';
      tDestino = rows?.[0]?.destino || '';

      if (!rx16.test(tOrigen)) {
        console.error(`Transfer error: No active card found for source ID ${idOrigen}.`);
        return res
          .status(404)
          .json({ success: false, message: 'La cuenta origen no existe o está inactiva' });
      }
      if (!rx16.test(tDestino)) {
        console.error(`Transfer error: No active card found for destination ID ${idDestino}.`);
        return res
          .status(404)
          .json({ success: false, message: 'La cuenta destino no existe o está inactiva' });
      }
      console.log(
        `IDs resolved to Cards: Source=${tOrigen.slice(0, 4)}..., Dest=${tDestino.slice(0, 4)}...`
      );
    } else {
      console.error('Transfer error: Missing data (cards or IDs).');
      return res
        .status(400)
        .json({ success: false, message: 'Faltan datos de origen/destino (tarjetas o IDs)' });
    }

    if (tOrigen === tDestino) {
      console.error('Transfer error: Source and destination are the same card.');
      return res
        .status(400)
        .json({ success: false, message: 'La cuenta origen y destino no pueden ser la misma' });
    }

    const conceptoStr = (concepto || 'Transferencia').toString().trim().substring(0, 255); // Use default and limit length

    console.log(
      `Executing SP sp_transferir_dinero(${tOrigen}, ${tDestino}, ${montoNum}, "${conceptoStr}")`
    );
    const [spResult]: any = await pool.query('CALL sp_transferir_dinero(?, ?, ?, ?)', [
      tOrigen,
      tDestino,
      montoNum,
      conceptoStr,
    ]);

    const resultadoTransferencia = spResult?.[0]?.[0];
    console.log('SP Result:', resultadoTransferencia);
    if (!resultadoTransferencia?.transferencia_id) {
      console.error('Transfer error: SP did not return a valid transfer ID.');
      throw new Error('No se pudo obtener el ID de la transferencia desde la base de datos');
    }
    const transferenciaId = resultadoTransferencia.transferencia_id;
    console.log(`DB Transfer successful. ID: ${transferenciaId}`);

    // --- Attempt to Send Email ---
    try {
      const [userEmailRows]: any = await pool.query(
        `SELECT u.USU_Correo FROM usuarios u JOIN perfiles p ON u.USU_ID = p.USU_ID JOIN cuentas_bancarias cb ON p.PEC_ID = cb.PEC_ID WHERE cb.CUB_NumeroTarjeta = ? LIMIT 1`,
        [tOrigen]
      );
      if (userEmailRows?.[0]?.USU_Correo) {
        const senderEmail = userEmailRows[0].USU_Correo;
        console.log(
          `Sending receipt email to ${senderEmail} for transfer ID: ${transferenciaId}...`
        );
        sendTransferReceipt(transferenciaId, senderEmail) // No await
          .then(() => console.log(`Email for transfer ${transferenciaId} queued.`))
          .catch((emailError) =>
            console.error(`FAILED to send email for transfer ${transferenciaId}:`, emailError)
          );
      } else {
        console.warn(
          `Could not find email for source card ${tOrigen.substring(0, 4)}... to send receipt.`
        );
      }
    } catch (dbEmailError) {
      console.error(
        `DB error fetching sender email for transfer ${transferenciaId}:`,
        dbEmailError
      );
    }
    // --- End Send Email ---

    res.json({
      success: true,
      message: 'Transferencia realizada correctamente',
      transferenciaId: transferenciaId,
      monto: resultadoTransferencia.monto,
      comision: resultadoTransferencia.comision,
    });
  } catch (error: any) {
    console.error('CATCH Error in /api/transfer:', error);
    const dbErrorMessage = error?.sqlMessage || error?.message || 'Error desconocido';
    let statusCode = 500;
    let friendlyMessage = 'Error al realizar la transferencia';

    if (/Saldo insuficiente/i.test(dbErrorMessage)) {
      statusCode = 400;
      friendlyMessage = 'Saldo insuficiente.';
    } else if (/origen no existe/i.test(dbErrorMessage)) {
      statusCode = 404;
      friendlyMessage = 'Cuenta origen no existe.';
    } else if (/destino no existe/i.test(dbErrorMessage)) {
      statusCode = 404;
      friendlyMessage = 'Cuenta destino no existe.';
    } else if (/origen está inactiva/i.test(dbErrorMessage)) {
      statusCode = 400;
      friendlyMessage = 'Cuenta origen inactiva.';
    } else if (/destino está inactiva/i.test(dbErrorMessage)) {
      statusCode = 400;
      friendlyMessage = 'Cuenta destino inactiva.';
    } else if (/mayor a cero/i.test(dbErrorMessage)) {
      statusCode = 400;
      friendlyMessage = 'Monto debe ser > 0.';
    }

    res.status(statusCode).json({ success: false, message: friendlyMessage });
  }
});

// =======================================================================
//  2. ENVÍO (OUTBOUND): CLABE (18 dígitos) y NOVA CAPITAL (10 dígitos)
// =======================================================================
app.post('/api/transfer/spei', async (req: Request, res: Response) => {
  const { cuentaOrigenId, clabeDestino, monto, concepto } = req.body || {};
  
  // URL OFICIAL DE NOVA CAPITAL (Se usa si la cuenta destino es de 10 dígitos)
  const URL_NOVA_CAPITAL = 'http://novacapital.icu/api/interbancario/recibir'; 

  // === Utils CLABE (Necesario para validar CLABE) ===
  function computeClabeCheckDigit(clabe17: string): number {
    const w = [3, 7, 1];
    let sum = 0;
    for (let i = 0; i < 17; i++) sum += Number(clabe17[i]) * w[i % 3];
    const mod = sum % 10;
    return (10 - mod) % 10;
  }
  function isValidClabe(clabe: string): boolean {
    const clean = (clabe || '').replace(/\D+/g, '');
    if (clean.length !== 18) return false;
    const expected = computeClabeCheckDigit(clean.slice(0, 17));
    return Number(clean[17]) === expected;
  }
  // =================================================

  try {
    const montoNum = Number(monto);
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      return res.status(400).json({ success: false, message: 'Monto inválido.' });
    }

    // 1. LIMPIEZA Y VALIDACIÓN DE CUENTA DESTINO
    const cuentaLimpia = String(clabeDestino || '').replace(/\D+/g, '');
    let destinoModo = 'EXTERNO'; // Valor por defecto

    // Si es CLABE (18 dígitos)
    if (cuentaLimpia.length === 18) {
        if (!isValidClabe(cuentaLimpia)) {
            return res.status(400).json({ success: false, message: 'CLABE inválida o con dígito verificador incorrecto.' });
        }
        destinoModo = 'CLABE';
    }
    // Si es Nova Capital (10 dígitos)
    else if (cuentaLimpia.length === 10) {
        destinoModo = 'EXTERNO'; // Usamos EXTERNO para que el SP sepa qué hacer
    }
    // Si es otro número (ej. tarjeta 16), tu SP sp_transferir_externo lo manejará como falla 
    // a menos que uses el modo 'TARJETA' (que no recomendamos para SPEI). 
    // Para simplificar, nos enfocamos en 10 y 18.
    else {
        return res.status(400).json({ success: false, message: 'La cuenta destino debe ser de 10 (Nova) o 18 (CLABE) dígitos.' });
    }

    // 2. OBTENER DATOS ORIGEN (NO CAMBIA)
    const [r1]: any = await pool.query(
      `SELECT CUB_NumeroTarjeta, CUB_Saldo FROM cuentas_bancarias WHERE CUB_ID = ? LIMIT 1`,
      [cuentaOrigenId]
    );
    const origen = r1?.[0];

    if (!origen) return res.status(404).json({ success: false, message: 'Cuenta origen no existe.' });
    if (origen.CUB_Saldo < montoNum) return res.status(400).json({ success: false, message: 'Saldo insuficiente.' });

    // 3. RETIRAR DINERO LOCALMENTE
    const conceptoSaliente = concepto || 'Transferencia SPEI Saliente';
    
    // El SP usará el modo que definimos (CLABE o EXTERNO)
    const [sp]: any = await pool.query(
      'CALL sp_transferir_externo(?, ?, ?, ?, ?)',
      [origen.CUB_NumeroTarjeta, destinoModo, cuentaLimpia, montoNum, conceptoSaliente]
    );
    const resultadoLocal = sp?.[0]?.[0]; 

    // 4. LÓGICA DE ENVÍO EXTERNO (Solo si es Nova Capital)
    if (cuentaLimpia.length === 10) {
        console.log(`Enviando $${montoNum} a Nova Capital (${URL_NOVA_CAPITAL})...`);
        
        try {
            const respuestaNova: any = await axios.post(URL_NOVA_CAPITAL, {
                cuentaDestino: cuentaLimpia,
                monto: montoNum,
                concepto: conceptoSaliente,
                bancoOrigen: 'FINANMEX',
                claveSecreta: 'SuperClaveSecreta123!'
            });

            if (respuestaNova.data.success || respuestaNova.status === 200) {
                console.log('Nova Capital confirmó la recepción.');
            } else {
                throw new Error(respuestaNova.data.message || 'Rechazado por Nova Capital.');
            }
        } catch (errorExterno: any) {
            // FALLO -> REEMBOLSO
            console.error('Fallo al conectar con Nova Capital:', errorExterno.message);
            
            await pool.query('CALL sp_depositar_dinero(?, ?, ?)', [
                origen.CUB_NumeroTarjeta, 
                montoNum, 
                'Reembolso: Fallo transferencia Nova Capital'
            ]);

            return res.status(502).json({ 
                success: false, 
                message: 'No se pudo completar la transferencia. Tu dinero ha sido reembolsado.' 
            });
        }
    }
    // Si son 18 dígitos, no enviamos POST, asumimos que es una transferencia SPEI normal registrada.
    // En un sistema real, un servicio batch enviaría este SPEI al sistema bancario central.
    // Aquí, simplemente la registramos como PENDIENTE/COMPLETADA.

    // 5. RESPUESTA FINAL
    return res.json({
        success: true,
        message: `Transferencia ${cuentaLimpia.length === 10 ? 'a Nova Capital' : 'SPEI'} registrada exitosamente.`,
        transferenciaId: resultadoLocal.transferencia_id
    });

  } catch (error: any) {
    console.error('Error interno SPEI:', error);
    res.status(500).json({ success: false, message: 'Error interno del servidor.' });
  }
});

  

// --- History and Receipt Routes ---
app.use('/api/transfer', transferenciasRoutes); // Includes GET /api/transfer/recibo/:id

// === Utils CLABE ===
function computeClabeCheckDigit(clabe17: string): number {
  const w = [3, 7, 1];
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += Number(clabe17[i]) * w[i % 3];
  const mod = sum % 10;
  return (10 - mod) % 10;
}

function isValidClabe(clabe: string): boolean {
  const clean = (clabe || '').replace(/\D+/g, '');
  if (clean.length !== 18) return false;
  const expected = computeClabeCheckDigit(clean.slice(0, 17));
  return Number(clean[17]) === expected;
}

// --- Depósito (por tarjeta o por ID interno de cuenta) ---
app.post('/api/deposito', async (req: Request, res: Response) => {
  console.log('POST /api/deposito', req.body);
  const { tarjeta, cuentaId, monto, concepto } = req.body || {};

  try {
    // Validación de monto
    const montoNum = Number(monto);
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      return res.status(400).json({ success: false, message: 'Monto inválido (> 0)' });
    }

    // Resolver tarjeta destino
    let tarjetaDestino = '';
    const rx16 = /^\d{16}$/;

    if (tarjeta) {
      tarjetaDestino = String(tarjeta).replace(/\s+/g, '');
      if (!rx16.test(tarjetaDestino)) {
        return res
          .status(400)
          .json({ success: false, message: 'La tarjeta debe tener 16 dígitos' });
      }
    } else if (cuentaId) {
      const id = Number(cuentaId);
      if (!Number.isFinite(id) || id <= 0) {
        return res.status(400).json({ success: false, message: 'ID de cuenta inválido' });
      }
      const [row]: any = await pool.query(
        `SELECT CUB_NumeroTarjeta AS tarjeta
           FROM cuentas_bancarias
          WHERE CUB_ID = ? AND CUB_Estatus = TRUE
          LIMIT 1`,
        [id]
      );
      tarjetaDestino = row?.[0]?.tarjeta || '';
      if (!rx16.test(tarjetaDestino)) {
        return res
          .status(404)
          .json({ success: false, message: 'Cuenta no existe o está inactiva' });
      }
    } else {
      return res
        .status(400)
        .json({ success: false, message: 'Proporciona "tarjeta" (16) o "cuentaId"' });
    }

    const conceptoStr = (concepto || 'Depósito').toString().trim().substring(0, 255);

    // Ejecutar SP de depósito
    console.log(`CALL sp_depositar_dinero(${tarjetaDestino}, ${montoNum}, "${conceptoStr}")`);
    const [sp]: any = await pool.query('CALL sp_depositar_dinero(?, ?, ?)', [
      tarjetaDestino,
      montoNum,
      conceptoStr,
    ]);

    const transferenciaId = sp?.[0]?.[0]?.transferencia_id;
    if (!transferenciaId) {
      return res.status(500).json({ success: false, message: 'No se obtuvo folio de depósito' });
    }

    // (Opcional) usar tu SP de recibo para devolver datos bonitos
    const [rec]: any = await pool.query('CALL sp_recibo_transferencia(?)', [transferenciaId]);
    const recibo = Array.isArray(rec) ? rec[0]?.[0] : null;

    return res.json({
      success: true,
      message: 'Depósito realizado correctamente',
      transferenciaId,
      recibo,
    });
  } catch (error: any) {
    console.error('Error en /api/deposito:', error);
    const dbMsg = error?.sqlMessage || error?.message || 'Error';
    let status = 500;
    let friendly = 'Error al realizar el depósito';

    if (/parámetros inválidos/i.test(dbMsg)) {
      status = 400;
      friendly = 'Parámetros inválidos.';
    } else if (/no existe/i.test(dbMsg)) {
      status = 404;
      friendly = 'Cuenta destino no existe.';
    } else if (/inactiva/i.test(dbMsg)) {
      status = 400;
      friendly = 'Cuenta destino inactiva.';
    } else if (/mayor a cero/i.test(dbMsg)) {
      status = 400;
      friendly = 'El monto debe ser mayor a cero.';
    }

    return res.status(status).json({ success: false, message: friendly });
  }
});

// Endpoint for transfer history BY INTERNAL ACCOUNT ID
app.get('/api/historial/:cuentaId', async (req: Request, res: Response) => {
  const cuentaIdStr = req.params.cuentaId;
  console.log(`GET request /api/historial/${cuentaIdStr}`);

  if (!cuentaIdStr || !/^\d+$/.test(cuentaIdStr)) {
    console.log('Error in /api/historial: invalid cuentaId.');
    return res.status(400).json({ success: false, message: 'ID de cuenta inválido' });
  }
  const cuentaId = parseInt(cuentaIdStr, 10);

  try {
    const [raw]: any = await pool.query('CALL sp_historial_transferencias(?)', [cuentaId]);
    const historial = raw?.[0] || [];
    console.log(`History found for account ${cuentaId}: ${historial.length} records.`);
    const rows = historial.map((r: any) => ({
      id: Number(r.TRA_ID),
      origenId: Number(r.CUB_ID_ORIGEN),
      destinoId: Number(r.CUB_ID_DESTINO),
      monto: Number(r.TRA_Monto ?? 0),
      fecha: r.TRA_Fecha, // Keep as ISO string or Datetime
      estatus: r.TRA_Estatus || 'COMPLETADA', // Default if null
      nombreOrigen: r.Nombre_Origen || 'Desconocido', // Source profile name
      nombreDestino: r.Nombre_Destino || 'Desconocido', // Destination profile name
    }));
    return res.json(rows); // Return history array
  } catch (error) {
    console.error(`Error in GET /api/historial/${cuentaId}:`, error);
    return res
      .status(500)
      .json({ success: false, message: 'Error interno del servidor al obtener historial' });
  }
});

// Ruta para obtener el historial global de todas las transferencias (solo gerentes)

app.get('/api/historial-transferencias', async (req: Request, res: Response) => {
  try {
    const [rows]: any = await pool.query('CALL sp_historial_transferencias_gerente()');
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'No hay transferencias registradas' });
    }
    res.json({ success: true, historial: rows[0] }); // Devolver el primer conjunto de resultados
  } catch (error) {
    res
      .status(500)
      .json({
        success: false,
        message: 'Error interno al obtener el historial global de transferencias',
      });
  }
});

// --- Contact Routes ---
app.post('/api/contactos', async (req: Request, res: Response) => {
  console.log('Received POST /api/contactos. Body:', req.body);
  const { userId, nombre, cuentaDestino, banco, tipo } = req.body;

  if (!userId || !nombre || !cuentaDestino || !tipo)
    return res.status(400).json({ success: false, message: 'Faltan datos requeridos' });
  
  // Aceptamos TARJETA o CLABE (el tipo TARJETA cubrirá 10 y 16 dígitos)
  if (tipo !== 'TARJETA' && tipo !== 'CLABE')
    return res.status(400).json({ success: false, message: 'Tipo debe ser TARJETA o CLABE' });

  const cuentaLimpia = cuentaDestino.toString().replace(/\s+/g, '');
  
  // 👇👇 CAMBIO CRÍTICO AQUÍ: Aceptar 10, 16 o 18 (y validar por tipo) 👇👇
  if (tipo === 'TARJETA') {
      // Permitimos 10 (Nova) o 16 (Tarjeta Debito)
      if (!/^\d{10}$/.test(cuentaLimpia) && !/^\d{16}$/.test(cuentaLimpia)) {
          return res.status(400).json({ 
              success: false, 
              message: 'La cuenta/tarjeta debe ser de 10 o 16 dígitos.' 
          });
      }
  } else if (tipo === 'CLABE') {
      if (!/^\d{18}$/.test(cuentaLimpia)) {
          return res.status(400).json({ 
              success: false, 
              message: 'La CLABE debe ser de 18 dígitos.' 
          });
      }
  }
  if (nombre.trim().length === 0 || nombre.length > 255)
    return res.status(400).json({ success: false, message: 'Nombre inválido.' });
  const bancoLimpio = banco ? banco.toString().trim().substring(0, 100) : null;

  try {
    const [result]: any = await pool.query(
      `INSERT INTO contactos (USU_ID, CON_Nombre, CON_CuentaDestino, CON_Banco, CON_Tipo) VALUES (?, ?, ?, ?, ?)`,
      [userId, nombre.trim(), cuentaLimpia, bancoLimpio, tipo]
    );
    console.log(`Contact saved for userId ${userId}. New ID: ${result.insertId}`);
    res
      .status(201)
      .json({
        success: true,
        message: 'Contacto guardado exitosamente',
        contactoId: result.insertId,
      });
  } catch (error: any) {
    console.error('Error saving contact to DB:', error);
    if (error.code === 'ER_DUP_ENTRY' && error.sqlMessage?.includes('UQ_Usuario_Cuenta')) {
      console.warn(
        `Attempt to save duplicate contact for userId ${userId}, account ${cuentaLimpia}`
      );
      return res
        .status(409)
        .json({ success: false, message: 'Esta cuenta ya existe en tus contactos.' }); // 409 Conflict
    }
    res.status(500).json({ success: false, message: 'Error interno al guardar el contacto' });
  }
});

app.get('/api/contactos/:userId', async (req: Request, res: Response) => {
  const userId = req.params.userId;
  console.log(`GET request /api/contactos/${userId}`);

  if (!userId || !/^\d+$/.test(userId)) {
    console.log('Error in /api/contactos: invalid userId.');
    return res.status(400).json({ success: false, message: 'ID de usuario inválido' });
  }
  try {
    const userIdNum = parseInt(userId, 10);
    const [rows]: any = await pool.query(
      `SELECT CON_ID, CON_Nombre, CON_CuentaDestino, CON_Banco, CON_Tipo FROM contactos WHERE USU_ID = ? ORDER BY CON_Nombre ASC`,
      [userIdNum]
    );
    console.log(`Contacts found for userId ${userId}: ${rows.length}`);
    const contactos = rows.map((r: any) => ({
      id: r.CON_ID,
      nombre: r.CON_Nombre,
      cuenta: r.CON_CuentaDestino, // Full number (card or CLABE)
      banco: r.CON_Banco || null,
      tipo: r.CON_Tipo, // 'TARJETA' or 'CLABE'
    }));
    res.json({ success: true, contactos }); // Return contacts array
  } catch (error) {
    console.error(`Error in GET /api/contactos/${userId}:`, error);
    res.status(500).json({ success: false, message: 'Error interno al obtener contactos' });
  }
});

app.delete('/api/contactos/:contactoId', async (req: Request, res: Response) => {
  const contactoIdStr = req.params.contactoId;
  console.log(`DELETE request /api/contactos/${contactoIdStr}`);

  if (!contactoIdStr || !/^\d+$/.test(contactoIdStr)) {
    console.error('Error deleting contact: Invalid ID:', contactoIdStr);
    return res.status(400).json({ success: false, message: 'ID de contacto inválido' });
  }
  const contactoId = parseInt(contactoIdStr, 10);

  // !! IMPORTANT: In a real app, verify that the authenticated user owns this contactId !!
  try {
    const [result]: any = await pool.query('DELETE FROM contactos WHERE CON_ID = ?', [contactoId]);
    if (result.affectedRows > 0) {
      console.log(`Contact ID ${contactoId} deleted.`);
      res.json({ success: true, message: 'Contacto eliminado exitosamente' });
    } else {
      console.warn(`Contact ID ${contactoId} not found for deletion.`);
      res.status(404).json({ success: false, message: 'Contacto no encontrado' });
    }
  } catch (error) {
    console.error(`Error deleting contact ID ${contactoId}:`, error);
    res.status(500).json({ success: false, message: 'Error interno al eliminar el contacto' });
  }
});

app.post('/api/interbancario/recibir', async (req: Request, res: Response) => {
    console.log('>>> SOLICITUD SPEI ENTRANTE <<<');
    console.log('Datos:', req.body);

    const { cuentaDestino, monto, concepto, bancoOrigen, claveSecreta } = req.body;

    // 1. SEGURIDAD: Verificar la llave maestra compartida
    if (claveSecreta !== 'SuperClaveSecreta123!') { 
        console.warn(`Intento fallido desde ${bancoOrigen}: Clave incorrecta.`);
        return res.status(401).json({ success: false, message: 'No autorizado: Clave incorrecta' });
    }

    try {
        // 2. VALIDAR: ¿Existe la cuenta en FINANMEX?
        const [rows]: any = await pool.query(
            'SELECT CUB_ID FROM cuentas_bancarias WHERE CUB_NumeroTarjeta = ? AND CUB_Estatus = 1', 
            [cuentaDestino]
        );

        if (rows.length === 0) {
            console.log(`Rechazado: Cuenta ${cuentaDestino} no existe en FINANMEX.`);
            return res.status(404).json({ success: false, message: 'Cuenta destino no encontrada en FINANMEX' });
        }

        // 3. APLICAR DEPÓSITO: Usamos tu SP local
        const conceptoFinal = `SPEI de ${bancoOrigen}: ${concepto}`;
        
        await pool.query('CALL sp_depositar_dinero(?, ?, ?)', [
            cuentaDestino, 
            parseFloat(monto), 
            conceptoFinal
        ]);

        console.log(`Depósito aplicado: $${monto} a cuenta ${cuentaDestino}`);
        
        // 4. CONFIRMAR ÉXITO A NOVA CAPITAL
        res.json({ success: true, message: 'Transferencia recibida y aplicada correctamente en Finanmex.' });

    } catch (error: any) {
        console.error('Error procesando SPEI entrante:', error);
        res.status(500).json({ success: false, message: 'Error interno en FINANMEX', error: error.message });
    }
});

// --- Start Server ---
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Backend Finanmex running at http://localhost:${PORT}`));
