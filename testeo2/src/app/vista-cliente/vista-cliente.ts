import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { ApiService, CreditoEstatus } from '../services/api.service'; // <-- Importar CreditoEstatus
import {
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle
} from '@ionic/angular/standalone';


@Component({
  selector: 'app-vista-cliente',
  standalone: true,
  imports: [CommonModule,
    IonContent,
    IonHeader,
    IonToolbar,
    IonTitle
  ],
  templateUrl: './vista-cliente.html',
  styleUrls: ['./vista-cliente.css']
})
export class VistaCliente implements OnInit {
  
  userName: string = 'Cargando...';
  accountBalance: string = '0.00';
  currency: string = 'MXN';

  // --- VARIABLES PARA FASE 3 ---
  creditoEstatus: CreditoEstatus['estatus'] = 'Cargando...';
  notificacionCredito: CreditoEstatus | null = null;
  loadingCredito = true;
  // -----------------------------

  constructor(
    private apiService: ApiService, 
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    const token = localStorage.getItem('token');
    
    if (token) {
      const userId = token.split('-').pop(); 

      if (userId) {
        // Cargar datos del dashboard
        this.apiService.getDashboardData(userId).subscribe({
          next: (data) => {
            this.userName = data.nombreCompleto;
            this.accountBalance = new Intl.NumberFormat('es-MX', {
              style: 'currency',
              currency: 'MXN'
            }).format(parseFloat(data.saldo)).replace('$', '').trim();
            this.cdr.detectChanges(); 
          },
          error: (err) => {
            console.error('Error al cargar datos del dashboard', err);
            this.userName = 'Error al cargar datos';
            this.accountBalance = 'N/A';
            this.cdr.detectChanges();
          }
        });

        // --- AÑADIR LLAMADA A ESTATUS DE CRÉDITO ---
        this.cargarEstatusDeCredito(userId);

      }
    } else {
        this.router.navigate(['/login']);
    }
  }

  // --- NUEVA FUNCIÓN ---
  cargarEstatusDeCredito(userId: string): void {
    this.loadingCredito = true;
    this.apiService.getCreditoEstatus(userId).subscribe({
      next: (res) => {
        if (res.success) {
          this.creditoEstatus = res.estatus;
          if (res.showNotification) {
            // Mostrar el pop-up
            this.notificacionCredito = res;
          }
        } else {
          this.creditoEstatus = 'NINGUNO'; // Fallback
        }
        this.loadingCredito = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error al cargar estatus de crédito', err);
        this.creditoEstatus = 'NINGUNO'; // Fallback
        this.loadingCredito = false;
        this.cdr.detectChanges();
      }
    });
  }

  // --- NUEVA FUNCIÓN ---
  cerrarNotificacion(accion: 'ignorar' | 'solicitar' | 'ver'): void {
    this.notificacionCredito = null; // Cierra el pop-up
    
    if (accion === 'solicitar') {
      this.onSolicitarCreditoClick();
    } else if (accion === 'ver') {
      this.onMiCreditoClick();
    }
    // Si es 'ignorar', solo se cierra
  }

  onOpcionesClick(): void {
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    this.router.navigate(['/login']);
  }

  onTransferenciasClick(): void { 
    this.router.navigate(['/cliente-transferencia']); 
  }

  onRetirosClick(): void { 
    this.router.navigate(['/cliente-depositar']); 
  }
  
  onPagosClick(): void { 
    console.log('Navegando a pagos...'); 
    // this.router.navigate(['/cliente-pagos']); // (ruta futura)
  }
  
  onSolicitarPrestamoClick(): void { 
    this.router.navigate(['/pedir-prestamo']); 
  }
  
  onConsultasClick(): void { 
    this.router.navigate(['/cliente-consulta']); 
  }

  // --- LÓGICA DE NAVEGACIÓN DE CRÉDITO (ACTUALIZADA) ---

  onSolicitarCreditoClick(): void {
    // Solo navega si no tiene una solicitud pendiente
    if (this.creditoEstatus !== 'PENDIENTE' && this.creditoEstatus !== 'APROBADA') {
      this.router.navigate(['/solicitar-credito']);
    }
  }

  onMiCreditoClick(): void {
    // Aún no creamos esta vista, pero la dejamos lista
    console.log('Navegando a /mi-credito (vista por crear)');
    // this.router.navigate(['/mi-credito']); // (ruta futura)
  }
}