import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../environments/environment';
/**
 * Representa la estructura de una cuenta bancaria desde el backend.
 */
export interface Cuenta {
  id: number;
  alias: string;
  numero: string;
  numeroTarjeta?: string;
  saldo: number;
  moneda: string;
  tipo: string;
  titular: string;
}

/**
 * Representa un registro de transferencia desde el historial.
 */
export interface historialTransferencias {
  id: number;
  origenId: number;
  destinoId: number;
  monto: number;
  fecha: string;
  estatus: string;
  nombreOrigen: string;
  nombreDestino: string;
  concepto: string; // agregado
  comision: number; // agregado
}

/**
 * Representa un contacto guardado para transferencias.
 */
export interface Contacto {
  id: number;
  nombre: string;
  cuenta: string;
  banco?: string;
  tipo: 'TARJETA' | 'CLABE';
}

export type DepositoPayload =
  | { tarjeta: string; monto: number; concepto?: string | null }
  | { cuentaId: number; monto: number; concepto?: string | null };

export interface DepositoResp {
  success: boolean;
  message?: string;
  transferenciaId?: number;
  recibo?: any;
}

/** Respuesta genérica del backend para resolver banco (CLABE/TARJETA) */
export interface BancoResp {
  ok: boolean;
  banco: string | null; // p. ej. "BBVA", "FINANMEX" o null si no se identifica
  msg?: string;
}

export interface PerfilCliente {
  PEC_Nombre: string;
  PEC_ApellidoPat: string;
  PEC_ApellidoMat: string;
  PEC_Tel: string;
  PEC_Nacimiento: string; // Viene como string 'YYYY-MM-DD'
  PEC_CURP: string;
  PEC_RFC: string | null;
  PEC_DireccionCompleta: string | null;
  PEC_IngresoMensual: number | null;
  USU_Correo: string;
  nombreCompleto: string;
}

export interface CreditoEstatus {
  success: boolean;
  estatus: 'APROBADA' | 'RECHAZADA' | 'PENDIENTE' | 'OFERTA' | 'NINGUNO' | 'Cargando...';
  showNotification: boolean;
  limite?: number;
  notas?: string;
  montoSugerido?: number;
}

@Injectable({
  providedIn: 'root',
})
export class ApiService {
  /** Hazla pública para poder usarla desde el componente (descargarRecibo) */
  public readonly baseUrl = environment.baseUrl;

  constructor(private http: HttpClient) {}

  // =======================================
  // CLIENT DASHBOARD & ACCOUNTS
  // =======================================
  getDashboardData(userId: string): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/api/dashboard/${encodeURIComponent(userId)}`);
  }

  getCuentasUsuario(userId: string): Observable<Cuenta[]> {
    return this.http.get<Cuenta[]>(
      `${this.baseUrl}/api/cuentas?userId=${encodeURIComponent(userId)}`
    );
  }

  // =======================================
  // TRANSFERS
  // =======================================
  transferirDinero(
    cuentaOrigen: number,
    cuentaDestino: number,
    monto: number,
    concepto: string
  ): Observable<{ success: boolean; message: string; transferenciaId?: number }> {
    return this.http.post<{ success: boolean; message: string; transferenciaId?: number }>(
      `${this.baseUrl}/api/transfer`,
      { cuentaOrigen, cuentaDestino, monto, concepto }
    );
  }
  // En ApiService
  transferSpei(body: {
    cuentaOrigenId: number;
    clabeDestino: string;
    bancoDestino: string;
    monto: number;
    concepto?: string;
  }) {
    return this.http.post<{
      success: boolean;
      message: string;
      transferenciaId?: number;
      comision?: number;
      monto?: number;
    }>(`${this.baseUrl}/api/transfer/spei`, body);
  }

  transferirDineroPorTarjeta(
    tarjetaOrigen: string,
    tarjetaDestino: string,
    monto: number,
    concepto: string
  ): Observable<{ success: boolean; message: string; transferenciaId?: number }> {
    const cleanOrigen = String(tarjetaOrigen).replace(/\s+/g, '');
    const cleanDestino = String(tarjetaDestino).replace(/\s+/g, '');
    return this.http.post<{ success: boolean; message: string; transferenciaId?: number }>(
      `${this.baseUrl}/api/transfer`,
      { tarjetaOrigen: cleanOrigen, tarjetaDestino: cleanDestino, monto, concepto }
    );
  }

  getHistorialTransferencias(cuentaId: number): Observable<historialTransferencias[]> {
    return this.http.get<historialTransferencias[]>(
      `${this.baseUrl}/api/historial/${encodeURIComponent(String(cuentaId))}`
    );
  }

  // =======================================
  // BANK LOOKUP (CLABE / TARJETA)
  // =======================================
  resolverBancoPorClabe(clabe: string): Observable<BancoResp> {
    const clean = String(clabe || '').replace(/\D+/g, '');
    return this.http.get<BancoResp>(
      `${this.baseUrl}/api/bancos/por-clabe/${encodeURIComponent(clean)}`
    );
  }

  resolverBancoPorTarjeta(tarjeta: string): Observable<BancoResp> {
    const clean = String(tarjeta || '')
      .replace(/\s+/g, '')
      .replace(/\D+/g, '');
    return this.http.get<BancoResp>(
      `${this.baseUrl}/api/bancos/por-tarjeta/${encodeURIComponent(clean)}`
    );
  }

  // =======================================
  // DEPOSITS
  // =======================================
  depositar(body: DepositoPayload) {
    return this.http.post<DepositoResp>(`${this.baseUrl}/api/deposito`, body);
  }

  // Azúcares sintácticos
  depositarPorTarjeta(tarjeta: string, monto: number, concepto?: string | null) {
    return this.depositar({
      tarjeta: String(tarjeta).replace(/\s+/g, ''),
      monto,
      concepto: concepto ?? null,
    });
  }

  depositarPorCuenta(cuentaId: number, monto: number, concepto?: string | null) {
    return this.depositar({ cuentaId, monto, concepto: concepto ?? null });
  }

  // =======================================
  // CONTACTS
  // =======================================
  guardarContacto(
    userId: string | number,
    nombre: string,
    cuentaDestino: string,
    tipo: 'TARJETA' | 'CLABE',
    banco?: string
  ): Observable<{ success: boolean; message?: string; contactoId?: number }> {
    return this.http.post<{ success: boolean; message?: string; contactoId?: number }>(
      `${this.baseUrl}/api/contactos`,
      { userId, nombre, cuentaDestino, tipo, banco }
    );
  }

  getContactos(userId: string | number): Observable<Contacto[]> {
    return this.http
      .get<{ success: boolean; contactos: Contacto[] }>(
        `${this.baseUrl}/api/contactos/${encodeURIComponent(String(userId))}`
      )
      .pipe(map((response) => response.contactos || []));
  }

  eliminarContacto(contactoId: number): Observable<{ success: boolean; message?: string }> {
    return this.http.delete<{ success: boolean; message?: string }>(
      `${this.baseUrl}/api/contactos/${encodeURIComponent(String(contactoId))}`
    );
  }

  // =======================================
  // EMPLOYEE DATA
  // =======================================
  getEmployeeData(userId: string): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/api/employee/${encodeURIComponent(userId)}`);
  }

  // =======================================
  // GLOBAL HISTORICAL DATA (only for admins)
  // =======================================
  obtenerHistorial(): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}/api/historial-transferencias`);
  }

  // =======================================
  // AUTHENTICATION
  // =======================================
  login(
    email: string,
    password: string
  ): Observable<{ success: boolean; token?: string; user?: any; message?: string }> {
    return this.http.post<{ success: boolean; token?: string; user?: any; message?: string }>(
      `${this.baseUrl}/api/login`,
      { email, password }
    );
  }

  createCliente(
    data: FormData
  ): Observable<{ success: boolean; message?: string; userId?: number }> {
    return this.http.post<{ success: boolean; message?: string; userId?: number }>(
      `${this.baseUrl}/api/register`,
      data
    );
  }

  // =======================================
  // PASSWORD RECOVERY
  // =======================================
  requestPasswordReset(email: string): Observable<{ success: boolean; message: string }> {
    return this.http.post<{ success: boolean; message: string }>(
      `${this.baseUrl}/api/password-reset/request`,
      { email }
    );
  }

  confirmPasswordReset(
    token: string,
    newPassword: string
  ): Observable<{ success: boolean; message: string }> {
    return this.http.post<{ success: boolean; message: string }>(
      `${this.baseUrl}/api/password-reset/confirm`,
      { token, newPassword }
    );
  }

  getClienteProfile(userId: string): Observable<{ success: boolean, profile: PerfilCliente }> {
    return this.http.get<{ success: boolean, profile: PerfilCliente }>(
      `${this.baseUrl}/api/profile/${encodeURIComponent(userId)}`
    );
  }

  solicitarCredito(data: any): Observable<{ success: boolean; message: string; solicitudId?: number }> {
    return this.http.post<{ success: boolean; message: string; solicitudId?: number }>(
      `${this.baseUrl}/api/credito/solicitar`,
      data
    );
  }

  getSolicitudesPendientes(): Observable<{ success: boolean, solicitudes: any[] }> {
    return this.http.get<{ success: boolean, solicitudes: any[] }>(
      `${this.baseUrl}/api/credito/solicitudes-pendientes`
    );
  }

  // --- NUEVO MÉTODO ---
  aprobarSolicitud(id: number, payload: { montoAprobado: number, tasaOrdinaria: number, notas?: string }): Observable<any> {
    return this.http.post(
      `${this.baseUrl}/api/credito/aprobar/${id}`,
      payload
    );
  }

  // --- NUEVO MÉTODO ---
  rechazarSolicitud(id: number, payload: { notas: string }): Observable<any> {
    return this.http.post(
      `${this.baseUrl}/api/credito/rechazar/${id}`,
      payload
    );
  }

  getActividadReciente(): Observable<{ success: boolean, actividad: any[] }> {
    return this.http.get<{ success: boolean, actividad: any[] }>(
      `${this.baseUrl}/api/actividad-reciente`
    );
  }

  getCreditoEstatus(userId: string): Observable<CreditoEstatus> {
    return this.http.get<CreditoEstatus>(
      `${this.baseUrl}/api/credito/estatus/${encodeURIComponent(userId)}`
    );
  }
}
