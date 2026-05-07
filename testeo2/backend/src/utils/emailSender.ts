import nodemailer from 'nodemailer';
import { pool } from '../db/mysql';
import axios from 'axios';


// NUNCA CAMBIAR ESTOS VALORES A MENOS QUE TENGAS TU CONTRASEÑA DE APLICACIÓN DE GMAIL ACTIVA
// POR SI QUIERES CAMBIARLA SE DEBE HACER DESDE LA CONFIGURACIÓN DE SEGURIDAD DE TU CUENTA DE GOOGLE
// DE SEGURIDAD DE 2 PASOS Y CREAR UNA CONTRASEÑA DE APLICACIÓN NUEVA
const GMAIL_USER = 'alexislunasantillan0@gmail.com'; // <-- TU CORREO GMAIL
const GMAIL_APP_PASSWORD = 'pbyp humi zthf kqeg'; // <-- TU CONTRASEÑA DE APLICACIÓN

// Crea un objeto transporter usando SMTP de Gmail
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: GMAIL_USER,
    pass: GMAIL_APP_PASSWORD,
  },
  tls: {
      rejectUnauthorized: false // Puede ser necesario en local
  }
});

console.log('Transporter de Nodemailer configurado para:', GMAIL_USER);

/**
 * Obtiene los detalles de la transferencia usando el SP sp_recibo_transferencia.
 * @param transferenciaId - ID de la transferencia.
 * @returns - Objeto con los detalles de la transferencia.
 */
async function getTransferDetails(transferenciaId: number): Promise<any> {
  console.log(`Obteniendo detalles para transferencia ID: ${transferenciaId}`);
  try {
    const [rows]: any = await pool.query('CALL sp_recibo_transferencia(?)', [transferenciaId]);
    if (rows && rows[0] && rows[0][0]) {
      console.log("Detalles obtenidos:", rows[0][0]);
      return rows[0][0];
    }
    throw new Error(`No se encontraron detalles para la transferencia ${transferenciaId}`);
  } catch (error) {
    console.error(`Error al obtener detalles para transferencia ${transferenciaId}:`, error);
    throw error;
  }
}

/**
 * Obtiene el recibo PDF desde el endpoint del backend.
 * @param transferenciaId - ID de la transferencia.
 * @returns - Buffer con los datos del PDF.
 */
async function getPdfReceipt(transferenciaId: number): Promise<Buffer> {
  // Asegúrate que tu backend corre en el puerto 3000 y la ruta es correcta
  const pdfUrl = `http://localhost:3000/api/transfer/recibo/${transferenciaId}`;
  console.log(`Intentando obtener PDF desde: ${pdfUrl}`);
  try {
    const response = await axios.get(pdfUrl, {
      responseType: 'arraybuffer',
      timeout: 10000
    });

    if (response.status !== 200) {
      throw new Error(`Error al obtener PDF: Estado ${response.status}`);
    }
    const responseData = response.data as ArrayBuffer;
    console.log(`PDF obtenido, tamaño: ${responseData.byteLength} bytes`);
    return Buffer.from(responseData);

  } catch (error: any) {
    console.error(`Error al obtener PDF para transferencia ${transferenciaId}:`, error.message);
    if (error.response) {
        console.error('Status del error:', error.response.status);
        try {
            const responseText = Buffer.from(error.response.data as ArrayBuffer).toString('utf-8');
            console.error('Data del error (inicio):', responseText.substring(0, 300));
        } catch (decodeError) {
            console.error('Data del error (no decodificable):', error.response.data);
        }
    } else if (error.request) {
        console.error('No se recibió respuesta del servidor para el PDF:', error.request);
    } else {
        console.error('Error en configuración de Axios:', error.message);
    }
     throw new Error(`No se pudo obtener el recibo PDF (ID: ${transferenciaId})`);
  }
}

/**
 * Envía el correo con el recibo de transferencia.
 * @param transferenciaId - El ID de la transferencia.
 * @param recipientEmail - La dirección de correo del destinatario.
 */
export async function sendTransferReceipt(transferenciaId: number, recipientEmail: string): Promise<void> {
  console.log(`Preparando correo para transferencia ${transferenciaId} a ${recipientEmail}`);
  try {
    const details = await getTransferDetails(transferenciaId);
    const pdfBuffer = await getPdfReceipt(transferenciaId);

    const fechaFormateada = details.fecha ? new Date(details.fecha).toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short' }) : 'N/D';
    const montoNumerico = parseFloat(details.monto ?? '0');
    const comisionNumerica = parseFloat(details.comision ?? '0');
    const montoFormateado = montoNumerico.toFixed(2);
    const comisionFormateada = comisionNumerica.toFixed(2);

    const mailOptions = {
      from: `"Finanmex Notificaciones" <${GMAIL_USER}>`,
      to: recipientEmail,
      subject: `Comprobante de Transferencia Finanmex #${transferenciaId}`,
      html: `
        <div style="font-family: sans-serif; line-height: 1.6;">
          <h1 style="color: #1a3d8f;">Transferencia Realizada</h1>
          <p>Hola,</p>
          <p>Se ha realizado una transferencia desde tu cuenta Finanmex. A continuación los detalles:</p>
          <hr style="border: none; border-top: 1px solid #eee;">
          <h2 style="color: #1a3d8f; font-size: 1.1em;">Detalles de la Operación</h2>
          <table style="width: 100%; border-collapse: collapse;">
            <tr style="border-bottom: 1px solid #eee;"><td style="padding: 5px 0;"><strong>ID Transferencia:</strong></td><td style="padding: 5px 0;">${details.id}</td></tr>
            <tr style="border-bottom: 1px solid #eee;"><td style="padding: 5px 0;"><strong>Fecha y Hora:</strong></td><td style="padding: 5px 0;">${fechaFormateada}</td></tr>
            <tr style="border-bottom: 1px solid #eee;"><td style="padding: 5px 0;"><strong>Cuenta Origen:</strong></td><td style="padding: 5px 0;">${details.nombre_origen || 'N/D'} (${details.origen_tarjeta_mask || '****'})</td></tr>
            <tr style="border-bottom: 1px solid #eee;"><td style="padding: 5px 0;"><strong>Cuenta Destino:</strong></td><td style="padding: 5px 0;">${details.nombre_destino || 'N/D'} (${details.destino_tarjeta_mask || '****'})</td></tr>
            <tr style="border-bottom: 1px solid #eee;"><td style="padding: 5px 0;"><strong>Monto Transferido:</strong></td><td style="padding: 5px 0;">$${montoFormateado} MXN</td></tr>
            <tr style="border-bottom: 1px solid #eee;"><td style="padding: 5px 0;"><strong>Comisión (7%):</strong></td><td style="padding: 5px 0;">$${comisionFormateada} MXN</td></tr>
            <tr style="border-bottom: 1px solid #eee;"><td style="padding: 5px 0;"><strong>Concepto:</strong></td><td style="padding: 5px 0;">${details.concepto || 'Transferencia'}</td></tr>
            <tr style="border-bottom: 1px solid #eee;"><td style="padding: 5px 0;"><strong>Estatus:</strong></td><td style="padding: 5px 0;">${details.estatus || 'N/D'}</td></tr>
          </table>
          <hr style="border: none; border-top: 1px solid #eee; margin-top: 15px;">
          <p>Se adjunta a este correo el comprobante oficial en formato PDF.</p>
          <p>Si no reconoces esta operación, por favor contacta a soporte.</p>
          <p>Gracias por usar Finanmex.</p>
        </div>
      `,
      attachments: [
        {
          filename: `Finanmex_Recibo_${transferenciaId}.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf'
        },
      ],
    };

    console.log(`Enviando correo a ${recipientEmail}...`);
    const info = await transporter.sendMail(mailOptions);
    console.log(`Correo enviado exitosamente para transferencia ${transferenciaId}! Message ID: ${info.messageId}`);
  } catch (error) {
    console.error(`FALLO TOTAL al procesar/enviar correo para transferencia ${transferenciaId} a ${recipientEmail}:`, error);
  }
}

/**
 * Envía un correo electrónico con el enlace para restablecer la contraseña.
 * @param recipientEmail La dirección de correo del destinatario.
 * @param resetLink El enlace único para restablecer la contraseña.
 */
export async function sendPasswordResetEmail(recipientEmail: string, resetLink: string): Promise<void> {
  console.log(`Preparando correo de reseteo para ${recipientEmail}`);
  try {
    const mailOptions = {
      from: `"Finanmex Soporte" <${GMAIL_USER}>`, // Remitente
      to: recipientEmail,                         // Destinatario
      subject: 'Restablece tu contraseña de Finanmex', // Asunto
      html: `
        <div style="font-family: sans-serif; line-height: 1.6; color: #333;">
          <div style="max-width: 600px; margin: 20px auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px; background-color: #f9f9f9;">
            <h1 style="color: #1a3d8f; text-align: center; margin-bottom: 25px;">Restablecer Contraseña</h1>
            <p>Hola,</p>
            <p>Hemos recibido una solicitud para restablecer la contraseña de tu cuenta Finanmex asociada a este correo electrónico.</p>
            <p>Para crear una nueva contraseña, por favor haz clic en el botón de abajo. <strong>Este enlace expirará en 5 minutos.</strong></p>
            <p style="text-align: center; margin: 30px 0;">
              <a href="${resetLink}" style="background-color: #386CE6; color: white; padding: 14px 25px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">
                Restablecer Contraseña
              </a>
            </p>
            <p>Si no solicitaste este cambio, puedes ignorar este correo de forma segura. Tu contraseña actual no se modificará.</p>
            <p>Gracias,<br>El equipo de Finanmex</p>
            <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
            <p style="font-size: 0.85em; color: #777; text-align: center;">Si tienes problemas con el botón, copia y pega la siguiente URL en tu navegador:</p>
            <p style="font-size: 0.8em; color: #555; word-break: break-all; text-align: center;">${resetLink}</p>
          </div>
        </div>
      `, // Cuerpo HTML mejorado
    };

    console.log(`Enviando correo de reseteo a ${recipientEmail}...`);
    const info = await transporter.sendMail(mailOptions);
    console.log(`Correo de reseteo enviado exitosamente a ${recipientEmail}! Message ID: ${info.messageId}`);

  } catch (error) {
    console.error(`FALLO al enviar correo de reseteo a ${recipientEmail}:`, error);
    // Considera lanzar el error si necesitas manejarlo externamente
    // throw error;
  }
}
