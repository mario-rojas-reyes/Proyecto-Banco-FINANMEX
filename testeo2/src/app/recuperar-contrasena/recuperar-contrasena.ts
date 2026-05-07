import { Component, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../services/api.service'; // Asegúrate que la ruta sea correcta

import {
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle
} from '@ionic/angular/standalone';


@Component({
  selector: 'app-recuperar-contrasena',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink
    // Ionic
    , IonContent, IonHeader, IonToolbar, IonTitle
  ], // Agrega RouterLink
  templateUrl: './recuperar-contrasena.html',
  styleUrls: ['./recuperar-contrasena.css']
})
export class RecuperarContrasena {
  email: string = '';
  mensaje: string = ''; // Para mostrar mensajes de éxito/estado
  errorMensaje: string = ''; // Para mostrar mensajes de error
  enviando: boolean = false; // Para deshabilitar el botón mientras se envía

  constructor(private apiService: ApiService, private router: Router, private cdr: ChangeDetectorRef) {}

  /**
   * Handles the form submission to request a password reset link.
   */
  onSubmit() {
    // Basic validation and check if already sending
    if (!this.email || !this.isValidEmail(this.email) || this.enviando) {
      if(!this.isValidEmail(this.email) && this.email) {
        this.errorMensaje = 'Por favor, ingresa un correo electrónico válido.';
      }
      this.cdr.detectChanges();
      return;
    }

    this.enviando = true;
    this.mensaje = 'Enviando solicitud...';
    this.errorMensaje = ''; // Clear previous errors
    this.cdr.detectChanges();

    // Call the API service to request the password reset
    this.apiService.requestPasswordReset(this.email).subscribe({
      next: (res) => {
        // Display the success message from the backend (generic for security)
        this.mensaje = res.message;
        this.enviando = false;
        this.cdr.detectChanges();
        // Optionally disable the form or clear the email field after success
        // this.email = ''; // Clear email field
      },
      error: (err) => {
        console.error('Error en solicitud de reseteo:', err);
        // Try to display a more specific error message if the backend sends one
        this.errorMensaje = err?.error?.message || 'Ocurrió un error al procesar la solicitud. Inténtalo más tarde.';
        this.mensaje = ''; // Clear the "sending" message
        this.enviando = false;
      }
    });
  }

  /**
   * Basic email format validation.
   * @param email The email string to validate.
   * @returns True if the email format is plausible, false otherwise.
   */
  private isValidEmail(email: string): boolean {
    // Simple regex for basic email structure check
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }
}
