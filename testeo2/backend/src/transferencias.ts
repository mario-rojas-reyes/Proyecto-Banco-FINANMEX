import { Router, Request, Response } from 'express';
import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { pool } from './db/mysql'; // Asegúrate que la ruta sea correcta

const router = Router();

/**
 * Helper para enmascarar tarjetas/CLABEs en el PDF.
 * @param mask El string de máscara de la BD (ej: **** **** **** 1234 o **************1234)
 */
function formatMaskForPdf(mask: string | null): string {
  if (!mask) return 'N/D';
  if (mask.startsWith('****')) {
    // Es tarjeta (ej: **** **** **** 1234)
    return mask;
  }
  if (mask.startsWith('**************')) {
    // Es CLABE (ej: **************1234)
    // Démosle formato 6-10-2
    return `** **** **** **${mask.substring(14)}`;
  }
  return mask; // Fallback
}

/**
 * Genera y sirve un recibo en PDF para una transferencia o depósito.
 */
router.get('/recibo/:id', async (req: Request, res: Response) => {
  const id = req.params.id;
  // Asegúrate que la ruta relativa suba 3 niveles (src -> backend -> testeo2)
  const rutaRecibos = path.join(__dirname, '../../../uploads/recibos');
  fs.mkdirSync(rutaRecibos, { recursive: true });
  const filePath = path.join(rutaRecibos, `recibo_${id}.pdf`);

  try {
    const [rows]: any = await pool.query('CALL sp_recibo_transferencia(?)', [id]);

    if (!rows || !rows[0] || !rows[0][0]) {
      return res.status(404).type('text').send(`No se encontraron detalles para el ID: ${id}`);
    }

    const recibo = rows[0][0];

    // --- Lógica para título y concepto (como en el paso anterior) ---
    const isDeposito = recibo.concepto && recibo.concepto.startsWith('[DEPÓSITO]');
    const titulo = isDeposito ? 'COMPROBANTE DE DEPÓSITO' : 'COMPROBANTE DE TRANSFERENCIA';
    let conceptoLimpio = recibo.concepto || 'N/A';
    if (isDeposito) {
      conceptoLimpio = recibo.concepto.replace('[DEPÓSITO] ', '').trim();
      if (conceptoLimpio === '') conceptoLimpio = 'Depósito'; 
    } else if (!conceptoLimpio) {
      conceptoLimpio = 'Transferencia';
    }
    
    // --- INICIO DE LA LÓGICA DE PDF ---
    const doc = new PDFDocument({ 
      size: 'A4', 
      margin: 50,
      // ✨ MEJORA: Añadir autoFirstPage: false para controlar la página
      autoFirstPage: false 
    });

    // Pip streams
    const streamArchivo = fs.createWriteStream(filePath);
    doc.pipe(streamArchivo);
    doc.pipe(res);

    // Set response headers
    res.setHeader('Content-Type', 'application/pdf');
    
    // -------------------------------------------------
    // ----- INICIO DE LA MEJORA 1 (Forzar descarga) -----
    // -------------------------------------------------
    // Cambiamos 'inline' por 'attachment'
    const fileName = isDeposito ? `Deposito_${id}.pdf` : `Transferencia_${id}.pdf`;
    res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
    // -------------------------------------------------
    // ----- FIN DE LA MEJORA 1 -----
    // -------------------------------------------------

    // --- Añadir página (ya que autoFirstPage es false) ---
    doc.addPage();

    // -------------------------------------------------
    // ----- INICIO DE LA MEJORA 2 (Reducir espacios) -----
    // -------------------------------------------------

    // --- Encabezado ---
    doc.fontSize(18).font('Helvetica-Bold') // Tamaño de título ligeramente reducido
       .text(`FINANMEX - ${titulo}`, {
         align: 'center',
         underline: true
       }).moveDown(1.0); // <-- Espacio reducido

    // --- Fecha ---
    doc.fontSize(11).font('Helvetica'); // Tamaño de fuente base reducido
    const fecha = new Date(recibo.fecha).toLocaleString('es-MX', {
        dateStyle: 'full', timeStyle: 'short'
    });
    doc.text(`Fecha: ${fecha}`, { align: 'left' }).moveDown(1.0); // <-- Espacio reducido

    // --- Origen y Destino ---
    let yPos = doc.y;

    if (!isDeposito) {
        doc.font('Helvetica-Bold').text('Cuenta Origen:', 50, yPos);
        doc.font('Helvetica').text(formatMaskForPdf(recibo.origen_tarjeta_mask), 200, yPos, { align: 'right' });
        yPos += 18; // <-- Espacio reducido
        doc.font('Helvetica-Bold').text('Titular Origen:', 50, yPos);
        doc.font('Helvetica').text(recibo.nombre_origen || 'N/D', 200, yPos, { align: 'right' });
        yPos += 22; // <-- Espacio reducido (más espacio entre bloques)
    }

    doc.font('Helvetica-Bold').text('Cuenta Destino:', 50, yPos);
    doc.font('Helvetica').text(formatMaskForPdf(recibo.destino_tarjeta_mask), 200, yPos, { align: 'right' });
    yPos += 18; // <-- Espacio reducido
    doc.font('Helvetica-Bold').text('Titular Destino:', 50, yPos);
    doc.font('Helvetica').text(recibo.nombre_destino || 'N/D', 200, yPos, { align: 'right' });
    yPos += 22; // <-- Espacio reducido

    // --- Línea divisoria ---
    doc.moveTo(50, yPos).lineTo(545, yPos).strokeColor('#aaaaaa').stroke().moveDown(0.8); // <-- Espacio reducido
    yPos += 15; // <-- Espacio reducido

    // --- Montos ---
    doc.fontSize(12); // Tamaño de fuente de montos reducido
    const monto = parseFloat(recibo.monto || '0').toFixed(2);
    const comision = parseFloat(recibo.comision || '0').toFixed(2); 
    const total = (parseFloat(monto) + parseFloat(comision)).toFixed(2);

    doc.font('Helvetica-Bold').text(isDeposito ? 'Monto Depositado:' : 'Monto Transferido:', 50, yPos);
    doc.font('Helvetica').text(`$${monto} MXN`, 200, yPos, { align: 'right' });
    yPos += 22; // <-- Espacio reducido

    if (!isDeposito) {
        doc.font('Helvetica-Bold').text('Comisión (7%):', 50, yPos);
        doc.font('Helvetica').text(`$${comision} MXN`, 200, yPos, { align: 'right' });
        yPos += 22; // <-- Espacio reducido

        doc.font('Helvetica-Bold').text('Total Descontado:', 50, yPos);
        doc.font('Helvetica-Bold').text(`$${total} MXN`, 200, yPos, { align: 'right' });
        yPos += 25; // <-- Espacio reducido
    } else {
        yPos += 25; // <-- Espacio reducido
    }

    // --- Concepto y Estatus ---
    doc.fontSize(11); // Volver al tamaño base
    const yConcepto = yPos;
    doc.font('Helvetica-Bold').text('Concepto:', 50, yConcepto);
    doc.font('Helvetica').text(conceptoLimpio, 200, yConcepto, { align: 'right' });
    yPos += 20; // <-- Espacio reducido

    doc.font('Helvetica-Bold').text('Estatus:', 50, yPos);
    doc.font('Helvetica-Bold')
       .fillColor(recibo.estatus === 'COMPLETADA' ? '#28a745' : '#dc3545') // Colores más vivos
       .text(recibo.estatus, 200, yPos, { align: 'right' });

    // -------------------------------------------------
    // ----- FIN DE LA MEJORA 2 -----
    // -------------------------------------------------

    // --- Pie de página ---
    // Mover el pie de página más arriba para asegurar que quepa
    doc.fillColor('#333333').fontSize(9).font('Helvetica')
       .text('Gracias por confiar en FINANMEX', 50, doc.page.height - 100, { align: 'center' }) // Subido
       .text('Documento generado automáticamente', { align: 'center' });

    // Finalizar el PDF
    doc.end();

  } catch (error: any) {
    console.error(`Error al generar el recibo PDF (ID: ${id}):`, error);
    res.status(500).type('text').send(`Error interno al generar el PDF: ${error.message}`);
  }
});

export default router;