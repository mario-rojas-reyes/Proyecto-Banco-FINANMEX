import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { ApiService } from '../../services/api.service';
import type { Cuenta, historialTransferencias } from '../../services/api.service'; 
import {
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle
} from '@ionic/angular/standalone';


type Step = 'initial' | 'same-bank' | 'different-bank';


@Component({
  selector: 'app-consultas',
  standalone: true,
  imports: [CommonModule,
    IonContent,
    IonHeader,
    IonToolbar,
    IonTitle
  ],
  templateUrl: './consultas.html',
  styleUrls: ['./consultas.css']
})
export class Consultas implements OnInit {
  isDebitCardFlipped: boolean = false;
  isPayrollCardFlipped: boolean = false;

   // Estado general
  currentStep: Step = 'initial';
  currency = 'MXN';
  userId = '';

  // Cuentas
  cuentas: Cuenta[] = [];
  selectedAccountId: number | null = null;
  cuentaOrigen = 0;

  // IDs por tipo
  debitoId: number | null = null;
  nominaId: number | null = null;

  // Historiales
  historyDebito: historialTransferencias[] = [];
  historyNomina: historialTransferencias[] = [];

  // Carga
  loadingDebito = false;
  loadingNomina = false;

  constructor(
    private apiService: ApiService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}
  ngOnInit(): void {
    const token = localStorage.getItem('token');
    if (!token) { this.router.navigate(['/login']); return; }

    this.userId = token.split('-').pop() || '';
    if (!this.userId) { this.router.navigate(['/login']); return; }

    this.apiService.getCuentasUsuario(this.userId).subscribe({
      next: (lista: Cuenta[]) => {
        this.cuentas = (lista ?? []).map(c => ({ ...c, saldo: Number(c.saldo ?? 0) }));

        const deb = this.cuentas.find(c => c.tipo === 'debito') || this.cuentas[0];
        const nom = this.cuentas.find(c => c.tipo === 'nomina');

        this.debitoId = deb?.id ?? null;
        this.nominaId = nom?.id ?? null;

        if (this.cuentas.length > 0) {
          this.selectedAccountId = this.cuentas[0].id;
          this.cuentaOrigen = this.cuentas[0].id;
          this.currency = this.cuentas[0].moneda || 'MXN';
        }

        if (this.debitoId !== null) this.loadHistoryDebito(this.debitoId);
        if (this.nominaId !== null) this.loadHistoryNomina(this.nominaId);

        this.cdr.detectChanges();
      },
      error: (err: unknown) => {
        console.error('Error cargando cuentas del usuario', err);
        this.cuentas = [];
        this.selectedAccountId = null;
        this.debitoId = null;
        this.nominaId = null;
        this.cdr.detectChanges();
      }
    });
  }

  private loadHistoryDebito(id: number): void {
    this.loadingDebito = true;
    this.apiService.getHistorialTransferencias(id).subscribe({
      next: (items: historialTransferencias[]) => {
        this.historyDebito = (items ?? []);
        this.loadingDebito = false;
        this.cdr.detectChanges();
      },
      error: (_err: unknown) => { this.loadingDebito = false; }
    });
  }

  private loadHistoryNomina(id: number): void {
    this.loadingNomina = true;
    this.apiService.getHistorialTransferencias(id).subscribe({
      next: (items: historialTransferencias[]) => {
        this.historyNomina = (items ?? []);
        this.loadingNomina = false;
        this.cdr.detectChanges();
      },
      error: (_err: unknown) => { this.loadingNomina = false; }
    });
  }

  toDate(v: string | Date): Date { return v instanceof Date ? v : new Date(v); }

  isIncoming(row: historialTransferencias, cuentaId: number): boolean {
    return row.destinoId === cuentaId;
  }

  get cuentaDebito() {
  return this.cuentas.find(c => c.id === this.debitoId!);
}
get cuentaNomina() {
  return this.cuentas.find(c => c.id === this.nominaId!);
}




  onOpcionesClick(): void {
    this.router.navigate(['/vista-cliente']);
  }

  flipDebitCard() {
  this.isDebitCardFlipped = !this.isDebitCardFlipped;
  }

  flipPayrollCard() {
    this.isPayrollCardFlipped = !this.isPayrollCardFlipped;
  }
  

  
}



