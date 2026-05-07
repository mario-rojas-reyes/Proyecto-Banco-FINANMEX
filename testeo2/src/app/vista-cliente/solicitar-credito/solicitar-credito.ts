import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms'; // Importar ReactiveFormsModule
import { ApiService, PerfilCliente } from '../../services/api.service';
import {
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle
} from '@ionic/angular/standalone';

@Component({
  selector: 'app-solicitar-credito',
  standalone: true, // <-- AÑADIR standalone: true
  imports: [CommonModule, ReactiveFormsModule,
    IonContent,
    IonHeader,
    IonToolbar,
    IonTitle
  ], // <-- AÑADIR Imports
  templateUrl: './solicitar-credito.html',
  styleUrls: ['./solicitar-credito.css']
})
export class SolicitarCredito implements OnInit {
  
  solicitudForm!: FormGroup;
  userId: string = '';
  isLoading = true;
  errorMessage = '';
  successMessage = '';

  constructor(
    private fb: FormBuilder,
    private apiService: ApiService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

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

    this.initForm();
    this.loadProfileData();
  }

  // Inicializa el formulario con todas las validaciones
  initForm(): void {
    this.solicitudForm = this.fb.group({
      // Datos pre-llenados (deshabilitados)
      nombreCompleto: [{ value: '', disabled: true }],
      curp: [{ value: '', disabled: true }],
      email: [{ value: '', disabled: true }],
      telefono: [{ value: '', disabled: true }],
      fechaNacimiento: [{ value: '', disabled: true }],
      
      // Datos nuevos (requeridos)
      rfc: ['', [Validators.required, Validators.pattern(/^[A-Z&Ñ]{3,4}\d{6}[A-Z\d]{3}$/i)]],
      direccion: ['', [Validators.required, Validators.minLength(10)]],
      ingresoMensual: [null, [Validators.required, Validators.min(1000)]], // Ingreso mínimo de 1000
      
      // Referencias (1 requerida, 2 opcional)
      referencia1Nombre: ['', [Validators.required, Validators.minLength(5)]],
      referencia1Tel: ['', [Validators.required, Validators.pattern(/^\d{10}$/)]],
      referencia1Parentesco: ['', Validators.required],
      
      referencia2Nombre: [''],
      referencia2Tel: ['', [Validators.pattern(/^\d{10}$/)]],
      referencia2Parentesco: ['']
    });
  }

  // Carga y pre-llena los datos del perfil del usuario
  loadProfileData(): void {
    this.isLoading = true;
    this.apiService.getClienteProfile(this.userId).subscribe({
      next: (res) => {
        if (res.success) {
          const profile = res.profile;
          
          // Formatear fecha si viene de la DB
          const fechaNac = profile.PEC_Nacimiento ? profile.PEC_Nacimiento.split('T')[0] : '';

          this.solicitudForm.patchValue({
            nombreCompleto: profile.nombreCompleto,
            curp: profile.PEC_CURP,
            email: profile.USU_Correo,
            telefono: profile.PEC_Tel,
            fechaNacimiento: fechaNac,
            // Pre-llenar si ya los tenemos de una solicitud anterior
            rfc: profile.PEC_RFC,
            direccion: profile.PEC_DireccionCompleta,
            ingresoMensual: profile.PEC_IngresoMensual
          });
        } else {
          this.errorMessage = 'No se pudo cargar tu perfil. Intenta más tarde.';
        }
        this.isLoading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.errorMessage = 'Error de conexión al cargar tu perfil.';
        this.isLoading = false;
        this.cdr.detectChanges();
      }
    });
  }

  // Helper para acceder fácil a los controles del form en el HTML
  get f() { return this.solicitudForm.controls; }

  // Envía el formulario
  onSubmit(): void {
    this.errorMessage = '';
    this.successMessage = '';

    if (this.solicitudForm.invalid) {
      this.solicitudForm.markAllAsTouched(); // Mostrar todos los errores
      this.errorMessage = 'Por favor, corrige los campos marcados en rojo.';
      return;
    }

    this.isLoading = true;
    
    // Usamos getRawValue() para incluir los campos deshabilitados (como nombre, curp, etc.)
    // aunque el backend por ahora no los usa, es buena práctica.
    const formData = this.solicitudForm.getRawValue();
    
    // Preparamos el payload solo con lo que el backend necesita
    const payload = {
      userId: this.userId,
      rfc: formData.rfc,
      direccion: formData.direccion,
      ingresoMensual: formData.ingresoMensual,
      referencia1Nombre: formData.referencia1Nombre,
      referencia1Tel: formData.referencia1Tel,
      referencia1Parentesco: formData.referencia1Parentesco,
      referencia2Nombre: formData.referencia2Nombre,
      referencia2Tel: formData.referencia2Tel,
      referencia2Parentesco: formData.referencia2Parentesco,
    };

    this.apiService.solicitarCredito(payload).subscribe({
      next: (res) => {
        if (res.success) {
          this.successMessage = '¡Solicitud enviada! Serás notificado cuando sea revisada por un ejecutivo.';
          this.isLoading = false;
          this.solicitudForm.disable(); // Deshabilitar form al éxito
          this.cdr.detectChanges();
          // Navegar de vuelta al dashboard después de 3 segundos
          setTimeout(() => this.router.navigate(['/vista-cliente']), 3000);
        }
      },
      error: (err) => {
        this.errorMessage = err?.error?.message || 'Ocurrió un error al enviar tu solicitud.';
        this.isLoading = false;
        this.cdr.detectChanges();
      }
    });
  }

  // Botón para volver
  onVolverClick(): void {
    this.router.navigate(['/vista-cliente']);
  }
}