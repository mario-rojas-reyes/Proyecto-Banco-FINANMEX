import { Component, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { CommonModule } from '@angular/common';
import { HttpClientModule } from '@angular/common/http';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-test-usuarios',
  standalone: true,
  imports: [CommonModule, HttpClientModule],
  templateUrl: './test-usuarios.html',
})
export class TestUsuarios implements OnInit {
  usuarios$!: Observable<any[]>;
  public readonly baseUrl = environment.baseUrl;
  
  constructor(private http: HttpClient) {}

  ngOnInit() {
    // CAMBIO AQUÍ: Apuntamos al nuevo endpoint que creamos
    this.usuarios$ = this.http.get<any[]>(`${this.baseUrl}/api/test/usuarios-completo`);
  }
}