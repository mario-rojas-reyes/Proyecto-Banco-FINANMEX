import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../../services/api.service';
import { CommonModule, CurrencyPipe, DatePipe } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import {
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle
} from '@ionic/angular/standalone';

@Component({
  selector: 'app-autorizar-solicitudes',
  standalone: true,
  imports: [CommonModule, CurrencyPipe, DatePipe, ReactiveFormsModule,
    IonContent,
    IonHeader,
    IonToolbar,
    IonTitle
  ],
  templateUrl: './autorizar-solicitudes.html',
  styleUrls: ['./autorizar-solicitudes.css']
})
export class AutorizarSolicitudes implements OnInit {
  
  loading = true;
  solicitudes: any[] = [];
  errorMessage = '';

  // Para el modal
  modalVisible = false;
  solicitudSeleccionada: any = null;
  aprobacionForm: FormGroup;
  isSubmitting = false;

  constructor(
    private apiService: ApiService,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private fb: FormBuilder
  ) {
    // Formulario para el modal de aprobación
    this.aprobacionForm = this.fb.group({
      montoAprobado: [null, [Validators.required, Validators.min(5000)]], // Límite mín 5000
      tasaOrdinaria: [null, [Validators.required, Validators.min(15), Validators.max(50)]], // Tasa entre 15% y 50%
      notas: ['Aprobado por sistema']
    });
  }

  ngOnInit(): void {
    this.cargarSolicitudes();
  }

  cargarSolicitudes(): void {
    this.loading = true;
    this.apiService.getSolicitudesPendientes().subscribe({
      next: (res) => {
        if (res.success) {
          this.solicitudes = res.solicitudes;
        } else {
          this.errorMessage = 'No se pudieron cargar las solicitudes.';
        }
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.errorMessage = 'Error de conexión al cargar solicitudes.';
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  // --- Acciones de Botones ---

  abrirModalAprobar(solicitud: any): void {
    this.solicitudSeleccionada = solicitud;
    
    // Sugerir un monto basado en el ingreso (Regla de negocio simple)
    // Límite sugerido = Ingreso Mensual * 4 (ej. 4 meses de sueldo)
    const ingreso = parseFloat(solicitud.PEC_IngresoMensual) || 10000;
    const montoRecomendado = Math.max(ingreso * 4, 5000); // Mínimo 5000
    
    this.aprobacionForm.reset({
      montoAprobado: montoRecomendado,
      tasaOrdinaria: 29.9, // Tasa estándar
      notas: `Aprobado basado en ingreso de ${ingreso}`
    });
    
    this.modalVisible = true;
  }

  cerrarModal(): void {
    this.modalVisible = false;
    this.solicitudSeleccionada = null;
  }

  // Rechazar (simple con prompt)
  onRechazar(solicitud: any): void {
    const notas = prompt('Por favor, ingresa el motivo del rechazo:');
    if (notas && notas.trim() !== '') {
      this.isSubmitting = true;
      this.apiService.rechazarSolicitud(solicitud.SOL_ID, { notas }).subscribe({
        next: () => {
          alert('Solicitud rechazada.');
          this.isSubmitting = false;
          this.cargarSolicitudes(); // Recargar la lista
        },
        error: (err) => {
          alert('Error al rechazar: ' + (err?.error?.message || 'Error desconocido'));
          this.isSubmitting = false;
        }
      });
    }
  }

  // Aprobar (desde el modal)
  confirmarAprobacion(): void {
    if (this.aprobacionForm.invalid) {
      this.aprobacionForm.markAllAsTouched();
      return;
    }

    this.isSubmitting = true;
    const payload = this.aprobacionForm.value;
    
    this.apiService.aprobarSolicitud(this.solicitudSeleccionada.SOL_ID, payload).subscribe({
      next: () => {
        alert('¡Solicitud APROBADA y Línea de Crédito creada exitosamente!');
        this.isSubmitting = false;
        this.cerrarModal();
        this.cargarSolicitudes(); // Recargar la lista
      },
      error: (err) => {
        alert('Error al aprobar: ' + (err?.error?.message || 'Error desconocido'));
        this.isSubmitting = false;
      }
    });
  }

  onVolverClick(): void {
    this.router.navigate(['/vista-ejecutivo']);
  }
}