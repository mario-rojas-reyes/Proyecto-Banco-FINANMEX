import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import {
  FormBuilder,
  Validators,
  FormGroup,
  ReactiveFormsModule
} from '@angular/forms';
import { CommonModule } from '@angular/common';
import { ApiService, Cuenta, DepositoResp } from '../../services/api.service';
import { Router } from '@angular/router';

// 👇 Ionic
import {
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle
} from '@ionic/angular/standalone';

@Component({
  selector: 'app-depositar',
  standalone: true,
  templateUrl: './depositar.html',
  styleUrls: ['./depositar.css'],
  imports: [
    CommonModule,
    ReactiveFormsModule,
    // Ionic
    IonContent,
    IonHeader,
    IonToolbar,
    IonTitle
  ]
})
export class Depositar implements OnInit {
  loading = false;
  errorMsg = '';
  okResp: DepositoResp | null = null;

  cuentas: Cuenta[] = [];
  userId: string = '';

  form!: FormGroup;

  constructor(
    private fb: FormBuilder,
    private api: ApiService, // Instancia de ApiService
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {
    this.form = this.fb.group({
      modo: ['tarjeta', Validators.required],
      tarjeta: ['', [Validators.pattern(/^\d{16}$/)]],
      cuentaId: [null as unknown as number],
      monto: [
        null as unknown as number,
        [Validators.required, Validators.min(0.01)]
      ],
      concepto: ['']
    });

    this.form.get('modo')?.valueChanges.subscribe(() => this.onModeChange());
    this.onModeChange();
  }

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

    if (this.userId) {
      this.api.getCuentasUsuario(this.userId).subscribe({
        next: (cs) => (this.cuentas = cs || []),
        error: () => {}
      });
    }
  }

  onVolver(): void {
    this.router.navigate(['/vista-cliente']);
  }

  onModeChange() {
    const modo = this.form.value.modo;
    this.form.get('tarjeta')?.clearValidators();
    this.form.get('cuentaId')?.clearValidators();

    if (modo === 'tarjeta') {
      this.form.patchValue({ cuentaId: null });
      this.form
        .get('tarjeta')
        ?.setValidators([Validators.required, Validators.pattern(/^\d{16}$/)]);
    } else {
      this.form.patchValue({ tarjeta: '' });
      this.form
        .get('cuentaId')
        ?.setValidators([Validators.required, Validators.min(1)]);
    }
    this.form.get('tarjeta')?.updateValueAndValidity();
    this.form.get('cuentaId')?.updateValueAndValidity();
  }

  onTarjetaInput(e: Event) {
    const input = e.target as HTMLInputElement;
    const soloDigitos = input.value.replace(/\D+/g, '').slice(0, 16);
    const bonito = soloDigitos.replace(/(\d{4})(?=\d)/g, '$1 ');
    input.value = bonito;
    this.form.get('tarjeta')?.setValue(soloDigitos, { emitEvent: false });
  }

  submit() {
    this.errorMsg = '';
    this.okResp = null;
    this.cdr.detectChanges();

    if (this.form.invalid) {
      this.errorMsg = 'Verifica los campos del formulario.';
      this.form.markAllAsTouched();
      this.cdr.detectChanges();
      return;
    }

    const { modo, tarjeta, cuentaId, monto, concepto } = this.form.value;
    const payload =
      modo === 'tarjeta'
        ? {
            tarjeta: String(tarjeta),
            monto: Number(monto),
            concepto: (concepto || null) as string | null
          }
        : {
            cuentaId: Number(cuentaId),
            monto: Number(monto),
            concepto: (concepto || null) as string | null
          };

    this.loading = true;
    this.api.depositar(payload as any).subscribe({
      next: (r) => {
        this.loading = false;
        if (!r?.success) {
          this.errorMsg =
            r?.message || 'Ocurrió un error realizando el depósito.';
          this.cdr.detectChanges();
          return;
        }

        this.okResp = r;
        this.cdr.detectChanges();

        if (r.transferenciaId) {
          this.descargarRecibo(r.transferenciaId);
        }

        if (this.userId) {
          this.api.getCuentasUsuario(this.userId).subscribe({
            next: (cs) => (this.cuentas = cs || []),
            error: () => {}
          });
        }

        this.form.patchValue({ monto: null, concepto: '' });
        this.form.markAsPristine();
        this.form.markAsUntouched();
      },
      error: (e) => {
        this.loading = false;
        this.errorMsg = e?.error?.message || 'Error de red/servidor.';
        this.cdr.detectChanges();
      }
    });
  }

  descargarRecibo(transferenciaId: number): void {
    const pdfUrl = `${this.api.baseUrl}/api/transfer/recibo/${transferenciaId}?t=${Date.now()}`;

    const link = document.createElement('a');
    link.href = pdfUrl;
    link.download = `Finanmex_Recibo_Deposito_${transferenciaId}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}
