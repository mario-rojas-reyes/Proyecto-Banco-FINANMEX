import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Retiros } from './retiros';

describe('Retiros', () => {
  let component: Retiros;
  let fixture: ComponentFixture<Retiros>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Retiros]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Retiros);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
