import { Component, OnInit, ChangeDetectorRef} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms'; // Import NgForm
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService } from '../services/api.service'; // Adjust path as needed
import {
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle
} from '@ionic/angular/standalone';


@Component({
  selector: 'app-restablecer-contrasena',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink,
    // Ionic
    IonContent, IonHeader, IonToolbar, IonTitle
  ],
  templateUrl: './restablecer-contrasena.html',
  styleUrls: ['./restablecer-contrasena.css'] // Create this CSS file
})
export class RestablecerContrasena implements OnInit {
  token: string | null = null;
  newPassword = '';
  confirmPassword = '';
  mensaje = '';
  errorMensaje = '';
  enviando = false;
  success = false; // Flag to hide form on success/final error

  constructor(
    private route: ActivatedRoute, // To read the token from URL
    private apiService: ApiService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  /**
   * On component initialization, extract the reset token from the URL query parameters.
   */
  ngOnInit(): void {
    this.token = this.route.snapshot.queryParamMap.get('token');
    if (!this.token) {
      this.errorMensaje = 'Token de restablecimiento no encontrado o inválido. Por favor, solicita un nuevo enlace.';
      this.success = true; // Hide the form if no token is present
    }
  }

  /**
   * Handles the submission of the new password form.
   */
  onSubmit(resetForm: NgForm) { // Receive form reference
    // Prevent submission if no token, already sending, or already succeeded/failed permanently
    if (!this.token || this.enviando || this.success || !resetForm.valid) {
        if (!resetForm.valid) {
            this.errorMensaje = 'Por favor, completa ambos campos de contraseña.';
        }
        this.cdr.detectChanges();
      return;
    }
    // Check if passwords match
    if (this.newPassword !== this.confirmPassword) {
      this.errorMensaje = 'Las contraseñas no coinciden.';
      // Optionally mark confirmPassword field as invalid (more advanced)
      this.cdr.detectChanges();
      return;
    }
    // Basic password length validation (can be enhanced)
    if (this.newPassword.length < 6) {
      this.errorMensaje = 'La nueva contraseña debe tener al menos 6 caracteres.';
      this.cdr.detectChanges();
      return;
    }

    // Set loading state and clear messages
    this.enviando = true;
    this.mensaje = 'Actualizando contraseña...';
    this.errorMensaje = '';
    this.cdr.detectChanges();

    // Call the API service to confirm the password reset
    this.apiService.confirmPasswordReset(this.token, this.newPassword).subscribe({
      next: (res) => {
        this.mensaje = res.message; // Display success message from backend
        this.success = true; // Hide the form
        this.enviando = false;
        // Optional: Redirect to login after a delay
        // setTimeout(() => this.router.navigate(['/login']), 4000);
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error al confirmar reseteo:', err);
        // Display error message from backend or a generic one
        this.errorMensaje = err?.error?.message || 'Error al actualizar la contraseña. El token puede ser inválido o haber expirado.';
        this.mensaje = ''; // Clear loading message
        this.enviando = false;
        // If the error indicates an invalid/expired token, hide the form
        // to prevent retries with the same bad token.
        if (err.status === 400 || err.status === 403) {
             this.success = true; // Use the success flag to hide form on final error too
        }
        this.cdr.detectChanges();
      }
    });
  }
}
