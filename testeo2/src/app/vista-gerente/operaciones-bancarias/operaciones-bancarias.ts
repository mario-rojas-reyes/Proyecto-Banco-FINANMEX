import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../../services/api.service'; // Asegúrate de que la ruta sea correcta
import { DatePipe, CurrencyPipe, CommonModule } from '@angular/common'; // Importa los pipes necesarios
import { ChangeDetectorRef } from '@angular/core';
import {
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle
} from '@ionic/angular/standalone';

@Component({
  selector: 'app-operaciones-bancarias',
  standalone: true,
  imports: [CommonModule, DatePipe, CurrencyPipe,
  IonContent, IonHeader, IonToolbar, IonTitle
  ], // Agrega los pipes al arreglo imports
  templateUrl: './operaciones-bancarias.html',
  styleUrls: ['./operaciones-bancarias.css']
})
export class OperacionesBancarias implements OnInit {

  historial: any[] = []; // Aquí guardamos las transferencias
  loading: boolean = true;  // Para mostrar un indicador de carga

  constructor(private apiService: ApiService, private router: Router,private cdRef: ChangeDetectorRef) {}

  ngOnInit(): void {
  this.loading = true;
  this.apiService.obtenerHistorial().subscribe((data) => {
    this.historial = data.historial || [];
    this.loading = false;
    this.cdRef.detectChanges(); // Forzar detección de cambios
  });
}

ngOnChanges() {
  this.cargarHistorial();  // Llamar al servicio cuando la vista cambia
}

cargarHistorial() {
  this.loading = true;
  this.apiService.obtenerHistorial().subscribe((data) => {
    this.historial = data.historial || [];
    this.loading = false;
  });
}

  // Llamada al endpoint para obtener todas las transferencias (Historial Global)
  obtenerHistorialGlobal(): void {
    this.apiService.obtenerHistorial().subscribe(
  (data) => {
    console.log('Historial global recibido:', data);  // Verifica que data.historial contenga la información correcta
    this.historial = data.historial || [];  // Asignamos el historial a la propiedad
    this.loading = false;  // Terminamos la carga
  },
  (error) => {
    console.error('Error al cargar el historial de transferencias', error);
    this.loading = false;
  }
);

  }

  onVolverClick(): void {
  this.router.navigate(['/vista-gerente'], { skipLocationChange: false }).then(() => {
    window.location.reload(); // Forzar recarga de la página completa.
  });
}

}
