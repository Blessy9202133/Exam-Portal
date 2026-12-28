import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, tap } from 'rxjs';

export interface ExamAccessInfo {
  isLinkActive: boolean;
  accessCode?: string;
  attemptsAllowed: number;
  attemptsUsed: number;
  status: 'NOT_ASSIGNED' | 'LINK_ACTIVE' | 'IN_PROGRESS' | 'COMPLETED' | 'LOCKED';
  computedStatus?: string;
  linkGeneratedAt?: string;
  lastAttemptAt?: string;
  adminRemark?: string;
  reattemptReason?: string;
  lastReattemptGrantedAt?: string;
}

export interface Employee {
  id: string;
  _id?: string;
  employeeId: string;
  name: string;
  email: string;
  department: string;
  level: string;
  rawLevel?: string;
  designation?: string;
  mobilePhone?: string;
  profilePhotoUrl?: string;
  reportingManager?: string;
  reportingManagerId?: string;
  role: 'EMPLOYEE' | 'ADMIN' | 'SUPER_ADMIN' | 'HOD';
  examAccess?: ExamAccessInfo;
}

export interface LoginResponse {
  token: string;
  employee: Employee;
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  
  public apiUrl: string = `${(window as any).runtimeConfig?.apiUrl || '/api'}/auth`;
  
  private currentEmployeeSubject = new BehaviorSubject<Employee | null>(this.getStoredEmployee());
  public currentEmployee$ = this.currentEmployeeSubject.asObservable();

  constructor(private http: HttpClient) {}

  login(credentials: { employeeId: string; password: string }): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.apiUrl}/login`, credentials).pipe(
      tap((res) => {
        localStorage.setItem('token', res.token);
        localStorage.setItem('employee', JSON.stringify(res.employee));
        this.currentEmployeeSubject.next(res.employee);
      })
    );
  }

  forgotPassword(identifier: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/forgot-password`, { identifier });
  }

  resetPassword(payload: { token: string; newPassword: string }): Observable<any> {
    return this.http.post(`${this.apiUrl}/reset-password`, payload);
  }

  refreshProfile(): Observable<Employee> {
    const token = this.getToken();
    return this.http.get<Employee>(`${this.apiUrl}/profile`, {
      headers: { Authorization: `Bearer ${token}` }
    }).pipe(
      tap((emp) => {
        if (emp) {
          const current = this.getStoredEmployee() || {};
          const updated = { ...current, ...emp };
          localStorage.setItem('employee', JSON.stringify(updated));
          this.currentEmployeeSubject.next(updated as Employee);
        }
      })
    );
  }

  uploadProfilePhoto(file: File): Observable<any> {
    const token = this.getToken();
    const formData = new FormData();
    formData.append('photo', file);
    return this.http.post<any>(`${this.apiUrl}/profile-photo`, formData, {
      headers: { Authorization: `Bearer ${token}` }
    }).pipe(
      tap((res) => {
        const current = this.getStoredEmployee();
        if (current && res?.profilePhotoUrl) {
          const updated = { ...current, profilePhotoUrl: res.profilePhotoUrl };
          localStorage.setItem('employee', JSON.stringify(updated));
          this.currentEmployeeSubject.next(updated);
        }
      })
    );
  }

  logout(): void {
    localStorage.removeItem('token');
    localStorage.removeItem('employee');
    this.currentEmployeeSubject.next(null);
  }

  getToken(): string | null {
    const token = localStorage.getItem('token');
    if (!token || token === 'null' || token === 'undefined') {
      return null;
    }
    return token;
  }

  getStoredEmployee(): Employee | null {
    const data = localStorage.getItem('employee');
    if (!data || data === 'null' || data === 'undefined') {
      return null;
    }
    try {
      return JSON.parse(data);
    } catch {
      return null;
    }
  }

  isLoggedIn(): boolean {
    return !!this.getToken() && !!this.getStoredEmployee();
  }

  isAdmin(): boolean {
    const emp = this.getStoredEmployee();
    return emp?.role === 'ADMIN' || emp?.role === 'SUPER_ADMIN' || emp?.role === 'HOD';
  }

  isSuperAdminOrHod(): boolean {
    const emp = this.getStoredEmployee();
    return emp?.role === 'SUPER_ADMIN' || emp?.role === 'HOD';
  }

  isFullAdmin(): boolean {
    const emp = this.getStoredEmployee();
    return emp?.role === 'ADMIN';
  }
}
