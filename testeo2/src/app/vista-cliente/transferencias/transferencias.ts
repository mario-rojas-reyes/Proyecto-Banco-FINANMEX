import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';

// Util de CLABE
import { parseAndValidateClabe } from '../../utils/clabe';

// API + tipos
import { ApiService, Contacto, Cuenta } from '../../services/api.service';

import {
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle
} from '@ionic/angular/standalone';

// Pasos/estados de la vista
type Step = 'initial' | 'same-bank' | 'different-bank' | 'select-contact';

@Component({
  selector: 'app-transferencias',
  standalone: true,
  imports: [CommonModule, FormsModule,
    IonContent,
    IonHeader,
    IonToolbar,
    IonTitle
  ],
  templateUrl: './transferencias.html',
  styleUrls: ['./transferencias.css']
})
export class Transferencias implements OnInit, OnDestroy {
  // --- Datos de usuario/cuentas ---
  cuentas: Cuenta[] = [];
  selectedAccountId: number | null = null;
  currency = 'MXN';
  userId = '';
  cuentaOrigen = 0;

  // --- Estado UI ---
  currentStep: Step = 'initial';
  cargandoContactos = false;
  showConfirm = false;

  // --- Formulario ---
  numeroTarjetaDestino = '';  // tarjeta (16), CLABE (18) o Nova (10)
  bankName = 'FINANMEX';
  recipientName = '';
  amount = '';
  concept = '';

  // --- Contactos ---
  contactosGuardados: Contacto[] = [];
  selectedContactId: number | null = null;
  isContactSelected = false;

  // --- Lookup banco ---
  isLookingUpBank = false;
  private _lookupDebounce: any = null;

  constructor(
    private apiService: ApiService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  // ================= Ciclo de vida =================
  ngOnInit(): void {
    const token = localStorage.getItem('token');
    if (!token) {
      this.router.navigate(['/login']);
      return;
    }
    this.userId = token.split('-').pop() || '';
    if (!this.userId) {
      this.router.navigate(['/login']);
      return;
    }
    this.cargarCuentasUsuario();
  }

  ngOnDestroy(): void {
    if (this._lookupDebounce) {
      clearTimeout(this._lookupDebounce);
      this._lookupDebounce = null;
    }
  }

  // ================= Cuentas =================
  cargarCuentasUsuario(): void {
    if (!this.userId) return;

    this.apiService.getCuentasUsuario(this.userId).subscribe({
      next: (lista: Cuenta[]) => {
        this.cuentas = (lista || []).map(c => ({ ...c, saldo: Number(c.saldo ?? 0) }));
        if (this.cuentas.length > 0 && !this.selectedAccountId) {
          this.selectedAccountId = this.cuentas[0].id;
        }
        this.onCambioCuenta();
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error cargando cuentas del usuario:', err);
        alert('No se pudieron cargar tus cuentas.');
        this.cuentas = [];
        this.selectedAccountId = null;
        this.cuentaOrigen = 0;
        this.cdr.detectChanges();
      }
    });
  }

  get cuentaSeleccionada(): Cuenta | undefined {
    return this.cuentas.find(c => c.id === this.selectedAccountId!);
  }

  get saldoFormateado(): string {
    const saldo = this.cuentaSeleccionada?.saldo ?? 0;
    const moneda = this.cuentaSeleccionada?.moneda || this.currency || 'MXN';
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: moneda }).format(saldo);
  }

  onCambioCuenta(): void {
    const sel = this.cuentaSeleccionada;
    if (sel) {
      this.currency = sel.moneda || 'MXN';
      this.cuentaOrigen = sel.id;
    }
  }

  // ================= Navegación UI =================
  onOpcionesClick(): void {
    if (['select-contact', 'same-bank', 'different-bank'].includes(this.currentStep)) {
      this.currentStep = 'initial';
      this.resetForm();
      this.contactosGuardados = [];
      this.selectedContactId = null;
    } else {
      this.router.navigate(['/vista-cliente']);
    }
  }

  onAgregarCuentaClick(): void {
    this.currentStep = 'same-bank';
    this.bankName = 'FINANMEX';
    this.resetForm(false);
    this.isContactSelected = false;
  }

  onCuentasRegistradasClick(): void {
    if (!this.selectedAccountId) {
      alert('Por favor, selecciona una cuenta de origen primero.');
      return;
    }
    this.currentStep = 'select-contact';
    this.cargarContactos();
  }

  resetForm(resetCuentaOrigen: boolean = true): void {
    if (resetCuentaOrigen && this.cuentas.length > 0) {
      this.selectedAccountId = this.cuentas[0].id;
      this.onCambioCuenta();
      this.isContactSelected = false;
    }
    this.numeroTarjetaDestino = '';
    this.bankName = (this.currentStep === 'same-bank') ? 'FINANMEX' : '';
    this.recipientName = '';
    this.amount = '';
    this.concept = '';
  }

  // ================= Contactos =================
  cargarContactos(): void {
    if (!this.userId) return;
    this.cargandoContactos = true;
    this.selectedContactId = null;

    this.apiService.getContactos(this.userId).subscribe({
      next: (contactos) => {
        this.contactosGuardados = contactos || [];
        this.cargandoContactos = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error al cargar contactos:', err);
        alert('No se pudieron cargar los contactos guardados.');
        this.contactosGuardados = [];
        this.cargandoContactos = false;
        this.currentStep = 'initial';
        this.cdr.detectChanges();
      }
    });
  }

  onSelectContact(contactoId: number): void {
    this.selectedContactId = contactoId;
    const contacto = this.contactosGuardados.find(c => c.id === contactoId);
    if (!contacto) return;

    this.recipientName = contacto.nombre;
    this.numeroTarjetaDestino = contacto.cuenta;
    this.bankName = contacto.banco || (contacto.tipo === 'TARJETA' ? 'FINANMEX' : '');
    this.currentStep = contacto.tipo === 'TARJETA' ? 'same-bank' : 'different-bank';
    this.amount = '';
    this.concept = '';
    this.isContactSelected = true;

    this.cdr.detectChanges();
  }

  onContinuarDesdeSeleccion(): void {
    if (this.selectedContactId !== null) {
      this.onSelectContact(this.selectedContactId);
    } else {
      alert('Por favor, selecciona un contacto de la lista.');
    }
  }

  // Botón "Continuar" (general)
  onContinuar(): void {
    if (this.currentStep === 'initial') {
      alert('Selecciona una opción para continuar.');
      return;
    }
    // Si estamos en flujo manual, validamos y vamos a confirmación
    this.abrirConfirmacion();
  }

  // ================= Guardar contacto =================
  onGuardarContactoClick(): void {
    const cuentaDestino = this.numeroTarjetaDestino.trim().replace(/\s+/g, '');
    const nombre = this.recipientName.trim();

    if (!cuentaDestino || !nombre) {
      alert('Ingresa número de cuenta y nombre del beneficiario.');
      return;
    }

    let tipo: 'TARJETA' | 'CLABE';
    
    // VALIDACIÓN AJUSTADA: Aceptamos 10, 16 o 18
    if (/^\d{16}$/.test(cuentaDestino)) {
      tipo = 'TARJETA';
    } else if (/^\d{18}$/.test(cuentaDestino)) {
      tipo = 'CLABE';
      const parsed = parseAndValidateClabe(cuentaDestino);
      if (!parsed.valid) {
        alert(parsed.error || 'CLABE inválida.');
        return;
      }
    } else if (/^\d{10}$/.test(cuentaDestino)) {
      // TRATAMOS NOVA CAPITAL (10 DÍGITOS) COMO 'TARJETA' PARA GUARDARLO
      // (OJO: Asegúrate que tu backend acepte guardar 10 dígitos en la tabla contactos)
      tipo = 'TARJETA'; 
    } else {
      alert('Número inválido: usa 10 (Nova), 16 (Tarjeta) o 18 dígitos (CLABE).');
      return;
    }

    const banco: string | undefined = (tipo === 'TARJETA') ? (this.bankName?.trim() || undefined) : undefined;

    this.apiService.guardarContacto(this.userId, nombre, cuentaDestino, tipo, banco)
      .subscribe({
        next: () => {
          alert(`Contacto "${nombre}" guardado exitosamente.`);
        },
        error: (err) => {
          console.error('Error al guardar contacto:', err);
          const msg = err?.error?.message || err?.message || 'No se pudo guardar.';
          alert(`Error: ${msg}`);
        }
      });
  }

  // ================= Confirmación / ejecución =================
  get montoNum(): number { return Number(this.amount || 0); }
  get comisionEstim(): number { const v = this.montoNum * 0.07; return Math.round(v * 100) / 100; }
  get totalCargo(): number { const v = this.montoNum + this.comisionEstim; return Math.round(v * 100) / 100; }
  get saldoDisponible(): number { return Number(this.cuentaSeleccionada?.saldo ?? 0); }
  get saldoPostOperacion(): number { return Math.round((this.saldoDisponible - this.totalCargo) * 100) / 100; }

  formatMoney(n: number): string {
    const moneda = this.cuentaSeleccionada?.moneda || this.currency || 'MXN';
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: moneda }).format(n || 0);
  }

  abrirConfirmacion(): void {
    if (!this.cuentaOrigen || !this.selectedAccountId) { alert('Selecciona una cuenta origen.'); return; }
    if (!this.numeroTarjetaDestino || !this.amount || !this.concept) { alert('Completa todos los campos requeridos.'); return; }

    const destino = String(this.numeroTarjetaDestino).replace(/\s+/g, '');
    const cuentaOrigenObj = this.cuentas.find(c => c.id === this.selectedAccountId);
    const tarjetaOrigen = String(cuentaOrigenObj?.numeroTarjeta || '').replace(/\s+/g, '');

    const esTarjeta = /^\d{16}$/.test(destino);
    const esClabe   = /^\d{18}$/.test(destino);
    const esNova    = /^\d{10}$/.test(destino); // <--- NUEVA VALIDACIÓN PARA NOVA

    if (!esTarjeta && !esClabe && !esNova) { 
        alert('Ingresa 10 (Nova), 16 (Tarjeta) o 18 dígitos (CLABE).'); 
        return; 
    }

    if (esTarjeta) {
      if (!/^\d{16}$/.test(tarjetaOrigen)) { alert('La tarjeta de origen parece inválida.'); return; }
      if (tarjetaOrigen === destino) { alert('La cuenta origen y destino no pueden ser la misma.'); return; }
    } else if (esClabe) {
      const parsed = parseAndValidateClabe(destino);
      if (!parsed.valid) { alert(parsed.error || 'CLABE destino inválida.'); return; }
    }

    if (!Number.isFinite(this.montoNum) || this.montoNum <= 0) { alert('El monto debe ser mayor a cero.'); return; }
    if (this.totalCargo > this.saldoDisponible) { alert('Saldo insuficiente para cubrir el monto y la comisión.'); return; }

    this.showConfirm = true;
  }

  confirmarTransferencia(): void {
    this.showConfirm = false;
    const destino = String(this.numeroTarjetaDestino).replace(/\s+/g, '');
    
    // Si es CLABE (18) O Nova (10), usamos el endpoint SPEI
    if (/^\d{18}$/.test(destino) || /^\d{10}$/.test(destino)) {
      this.ejecutarTransferenciaSpei();
    } else {
      // Si son 16 dígitos, asumimos interno (o tarjeta debito)
      this.ejecutarTransferenciaMismoBanco();
    }
  }

  cancelarConfirmacion(): void {
    this.showConfirm = false;
  }

  // Transferencia Interna (Finanmex -> Finanmex)
  ejecutarTransferenciaMismoBanco(): void {
    const cuentaOrigenObj = this.cuentas.find(c => c.id === this.selectedAccountId);
    if (!cuentaOrigenObj?.numeroTarjeta) {
      alert('No se encontró el número de tarjeta de origen.');
      return;
    }
    const tarjetaOrigen = String(cuentaOrigenObj.numeroTarjeta).replace(/\s+/g, '');
    const tarjetaDestino = String(this.numeroTarjetaDestino || '').replace(/\s+/g, '');
    const montoNum = this.montoNum;
    const conceptoStr = String(this.concept).trim();

    this.apiService.transferirDineroPorTarjeta(tarjetaOrigen, tarjetaDestino, montoNum, conceptoStr)
      .subscribe({
        next: (data) => {
          alert('Transferencia realizada correctamente!');
          if (data?.transferenciaId) {
            this.descargarRecibo(data.transferenciaId);
          }
          this.cargarCuentasUsuario();
          this.router.navigate(['/vista-cliente']);
        },
        error: (err) => {
          console.error('Error en la transferencia:', err);
          const errorMessage = err?.error?.message || err?.message || 'Error desconocido';
          alert(`Error al realizar la transferencia: ${errorMessage}`);
        }
      });
  }

  // Transferencia Externa (SPEI / Nova Capital)
  private ejecutarTransferenciaSpei(): void {
    const cuentaOrigenId = this.selectedAccountId!;
    const clabeDestino = String(this.numeroTarjetaDestino).replace(/\s+/g, '');
    const bancoDestino = this.bankName?.trim() || 'EXTERNO';
    const monto = this.montoNum;
    const concepto = String(this.concept).trim();

    this.apiService.transferSpei({ cuentaOrigenId, clabeDestino, bancoDestino, monto, concepto })
      .subscribe({
        next: (res) => {
          alert('Transferencia enviada correctamente.');
          if (res?.transferenciaId) {
            this.descargarRecibo(res.transferenciaId);
          }
          this.cargarCuentasUsuario();
          this.router.navigate(['/vista-cliente']);
        },
        error: (err) => {
          const msg = err?.error?.message || err?.message || 'Error al procesar SPEI.';
          alert(msg);
        }
      });
  }

  descargarRecibo(transferenciaId: number): void {
    const pdfUrl = `${(this.apiService as any).baseUrl}/api/transfer/recibo/${transferenciaId}?t=${Date.now()}`;
    const link = document.createElement('a');
    link.href = pdfUrl;
    link.download = `recibo_${transferenciaId}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // ================= Input handler: detectar banco =================
  onNumeroDestinoChange(value: string) {
    this.numeroTarjetaDestino = (value || '').replace(/\s+/g, '');
    
    // Limpiamos banco por defecto
    // (Solo lo limpiamos si NO es Nova detectado previamente para evitar parpadeo)
    // Pero mejor recalculamos siempre.
    
    if (this._lookupDebounce) clearTimeout(this._lookupDebounce);

    this._lookupDebounce = setTimeout(() => {
      const len = this.numeroTarjetaDestino.length;

      // 1. Detección NOVA CAPITAL (10 dígitos)
      if (len === 10) {
        this.bankName = 'NOVA CAPITAL';
        // Forzamos la vista de "Otro Banco" visualmente
        if (this.currentStep !== 'different-bank') {
            this.currentStep = 'different-bank';
            this.isContactSelected = false;
            this.cdr.detectChanges();
        }
        return;
      }

      // 2. Auto-cambio de step para CLABE (18)
      if (len === 18 && this.currentStep !== 'different-bank') {
        this.currentStep = 'different-bank';
        this.isContactSelected = false;
        this.cdr.detectChanges();
      } else if (len === 16 && this.currentStep !== 'same-bank') {
        this.currentStep = 'same-bank';
        this.isContactSelected = false;
        this.cdr.detectChanges();
      }

      // 3. Consultar API para CLABE (18)
      if (len === 18) {
        const parsed = parseAndValidateClabe(this.numeroTarjetaDestino);
        if (!parsed.valid) { 
            this.bankName = parsed.error || 'CLABE inválida'; 
            return; 
        }
        this.isLookingUpBank = true;
        this.apiService.resolverBancoPorClabe(this.numeroTarjetaDestino).subscribe({
          next: (resp) => { this.bankName = resp?.banco || '(Banco no encontrado)'; this.isLookingUpBank = false; },
          error: () => { this.bankName = '(Error consultando banco)'; this.isLookingUpBank = false; }
        });
        return;
      }

      // 4. Consultar API para Tarjeta (16)
      if (len === 16) {
        this.isLookingUpBank = true;
        this.apiService.resolverBancoPorTarjeta(this.numeroTarjetaDestino).subscribe({
          next: (resp) => { this.bankName = resp?.banco || '(Emisor desconocido)'; this.isLookingUpBank = false; },
          error: () => { this.bankName = '(Error consultando banco)'; this.isLookingUpBank = false; }
        });
        return;
      }
      
      // Si no es ninguno
      this.bankName = '';

    }, 300);
  }
}