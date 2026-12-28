import { Component, OnInit, OnDestroy, ChangeDetectorRef, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AdminService } from '../../services/admin.service';
import { AuthService } from '../../services/auth.service';
import {
  downloadCertificatePng,
  createCertificateDataUrl,
  downloadCertificatesZip,
} from '../../utils/certificateGenerator';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="container-fluid py-4 px-4" *ngIf="!apiError">
      <!-- Admin Header -->
      <div class="d-flex flex-wrap align-items-center justify-content-between mb-4 gap-3">
        <div>
          <div class="d-flex align-items-center gap-2 mb-1">
            <h4 class="fw-bold text-dark mb-0">
              <i class="bi bi-speedometer2 me-2 text-primary" *ngIf="isFullAdmin"></i>
              <i class="bi bi-shield-shaded me-2 text-primary" *ngIf="isSuperAdminOrHod"></i>
              {{ isSuperAdminOrHod ? ((stats?.managerName ? stats.managerName + ' — ' : '') + (hodDepartment ? hodDepartment + ' ' : '') + 'Reporting Manager Portal') : 'Admin Control Center' }}
            </h4>
            <span class="badge bg-warning text-dark px-2.5 py-1" *ngIf="isSuperAdminOrHod">SUPER ADMIN</span>
            <span class="badge bg-primary px-2.5 py-1" *ngIf="isFullAdmin">MASTER ADMIN</span>
          </div>
          <p class="text-muted small mb-0" *ngIf="isFullAdmin">Manage department templates, employee registration, and assessment results.</p>
          <p class="text-muted small mb-0" *ngIf="isSuperAdminOrHod">Manage {{ hodDepartment }} question bank, team exam authorizations, and employee assessment results.</p>
        </div>
        <button class="btn btn-outline-secondary btn-sm rounded-3 shadow-xs" (click)="refreshDashboardData()">
          <i class="bi bi-arrow-clockwise me-1"></i> Refresh Data
        </button>
      </div>

      <!-- Sleek KPI Metrics Cards -->
      <div class="row g-3 mb-4">
        <div class="col-md-4">
          <div class="card border-0 shadow-xs rounded-4 p-3 bg-primary text-white">
            <div class="d-flex justify-content-between align-items-center">
              <div>
                <small class="text-white-50 text-uppercase fw-bold fs-7">
                  {{ isSuperAdminOrHod ? 'Reporting Team Members' : 'Registered Employees' }}
                </small>
                <h3 class="fw-bold mt-1 mb-0 font-monospace">
                  <span *ngIf="isDataLoading" class="spinner-border spinner-border-sm me-2"></span>
                  {{ stats?.totalEmployees || 0 }}
                </h3>
              </div>
              <div class="fs-1 opacity-50"><i class="bi bi-people-fill"></i></div>
            </div>
          </div>
        </div>

        <div class="col-md-4">
          <div class="card border-0 shadow-xs rounded-4 p-3 bg-dark text-white">
            <div class="d-flex justify-content-between align-items-center">
              <div>
                <small class="text-white-50 text-uppercase fw-bold fs-7">
                  {{ isSuperAdminOrHod ? (hodDepartment + ' Question Bank') : 'Question Bank Size' }}
                </small>
                <h3 class="fw-bold text-warning mt-1 mb-0 font-monospace">
                  <span *ngIf="isDataLoading" class="spinner-border spinner-border-sm me-2"></span>
                  {{ stats?.totalQuestions || 0 }} <span class="fs-6 text-white-50 fw-normal">Questions</span>
                </h3>
              </div>
              <div class="fs-1 opacity-50"><i class="bi bi-file-earmark-text-fill"></i></div>
            </div>
          </div>
        </div>

        <div class="col-md-4">
          <div class="card border-0 shadow-xs rounded-4 p-3 bg-success text-white">
            <div class="d-flex justify-content-between align-items-center">
              <div>
                <small class="text-white-50 text-uppercase fw-bold fs-7">
                  {{ isSuperAdminOrHod ? 'Team Exams Completed' : 'Exams Completed' }}
                </small>
                <h3 class="fw-bold mt-1 mb-0 font-monospace">
                  <span *ngIf="isDataLoading" class="spinner-border spinner-border-sm me-2"></span>
                  {{ stats?.totalAttempts || 0 }}
                </h3>
              </div>
              <div class="fs-1 opacity-50"><i class="bi bi-file-earmark-check-fill"></i></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Clean Tab Bar Navigation -->
      <ul class="nav nav-pills mb-4 bg-white p-2 rounded-3 shadow-xs border gap-1">
        <li class="nav-item">
          <button class="nav-link fw-semibold px-3 py-2" [class.active]="activeTab === 'template-upload'" (click)="activeTab = 'template-upload'">
            <i class="bi bi-file-earmark-arrow-up-fill me-1"></i> Department Question Files
          </button>
        </li>
        <!-- User Profiles & Registration: Strictly for Master Admin -->
        <li class="nav-item" *ngIf="isFullAdmin">
          <button class="nav-link fw-semibold px-3 py-2" [class.active]="activeTab === 'user-management'" (click)="activeTab = 'user-management'">
            <i class="bi bi-people-fill me-1"></i> User Profiles & Registration
          </button>
        </li>
        <li class="nav-item">
          <button class="nav-link fw-semibold px-3 py-2" [class.active]="activeTab === 'exam-access'" (click)="activeTab = 'exam-access'">
            <i class="bi bi-link-45deg me-1 fs-5"></i> Exam Link & Attempt Control
          </button>
        </li>
        <li class="nav-item">
          <button class="nav-link fw-semibold px-3 py-2" [class.active]="activeTab === 'attempts'" (click)="activeTab = 'attempts'">
            <i class="bi bi-journal-check me-1"></i> Exam Results
          </button>
        </li>
      </ul>

      <!-- TAB 1: Department Question Management -->
      <div *ngIf="activeTab === 'template-upload'">
        <div class="d-flex flex-wrap align-items-center justify-content-between mb-3 gap-2">
          <div>
            <h6 class="fw-bold text-dark mb-0">
              <i class="bi bi-building me-2 text-primary"></i>
              {{ isSuperAdminOrHod ? (hodDepartment + ' Department Question Management') : 'Department Question Management' }}
            </h6>
            <small class="text-muted" *ngIf="isFullAdmin">Showing {{ filteredDeptStats.length }} of {{ stats?.deptStats?.length || 0 }} Departments</small>
            <small class="text-muted" *ngIf="isSuperAdminOrHod">Download the Excel template once, then upload or export question banks per category</small>
          </div>

          <div class="d-flex flex-wrap align-items-center gap-2">
            <!-- Single Shared Excel Template Download Button -->
            <button
              class="btn btn-outline-success btn-sm fw-bold d-flex align-items-center gap-1 shadow-xs"
              (click)="downloadExcelTemplate(hodDepartment || 'Question_Bank')"
            >
              <i class="bi bi-file-earmark-excel-fill"></i>
              <span>Download Excel Template (.xlsx)</span>
            </button>

            <!-- Search & Filter Controls: Only shown for Full Admin -->
            <ng-container *ngIf="isFullAdmin">
              <div class="input-group input-group-sm" style="width: 240px;">
                <span class="input-group-text bg-white text-muted"><i class="bi bi-search"></i></span>
                <input
                  type="text"
                  class="form-control"
                  placeholder="Search departments..."
                  [(ngModel)]="deptSearchTerm"
                />
                <button *ngIf="deptSearchTerm" class="btn btn-outline-secondary" (click)="deptSearchTerm = ''">
                  <i class="bi bi-x"></i>
                </button>
              </div>

              <div class="btn-group btn-group-sm" role="group">
                <button
                  class="btn"
                  [ngClass]="deptFilterMode === 'ALL' ? 'btn-primary' : 'btn-outline-secondary'"
                  (click)="deptFilterMode = 'ALL'"
                >
                  All ({{ stats?.deptStats?.length || 0 }})
                </button>
                <button
                  class="btn"
                  [ngClass]="deptFilterMode === 'ACTIVE' ? 'btn-success' : 'btn-outline-secondary'"
                  (click)="deptFilterMode = 'ACTIVE'"
                >
                  Active
                </button>
                <button
                  class="btn"
                  [ngClass]="deptFilterMode === 'EMPTY' ? 'btn-secondary' : 'btn-outline-secondary'"
                  (click)="deptFilterMode = 'EMPTY'"
                >
                  Empty
                </button>
              </div>
            </ng-container>
          </div>
        </div>

        <!-- Clean Table Template for Department Question Management -->
        <div class="card border-0 shadow-xs rounded-4 overflow-hidden mb-4" *ngIf="stats?.deptStats">
          <div class="table-responsive">
            <table class="table table-hover align-middle mb-0 small">
              <thead class="bg-light">
                <tr>
                  <th class="ps-4">Department / Category</th>
                  <th>Status</th>
                  <th class="text-center">Employees</th>
                  <th class="text-center">Active Questions</th>
                  <th class="pe-4 text-end">Question Bank Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let d of filteredDeptStats">
                  <td class="ps-4 fw-bold text-dark">{{ d.department }}</td>
                  <td>
                    <span
                      class="badge px-2.5 py-1"
                      [ngClass]="d.questionCount > 0 ? 'bg-success-subtle text-success border border-success-subtle' : 'bg-secondary-subtle text-secondary'"
                    >
                      {{ d.questionCount > 0 ? 'Active' : 'Empty' }}
                    </span>
                  </td>
                  <td class="text-center fw-semibold text-muted">
                    <i class="bi bi-people me-1"></i>{{ d.employeeCount || 0 }}
                  </td>
                  <td class="text-center">
                    <span class="fw-bold text-primary fs-6">{{ d.questionCount }}</span>
                  </td>
                  <td class="pe-4 text-end">
                    <div class="d-inline-flex align-items-center gap-2">
                      <button
                        class="btn btn-outline-success btn-sm fw-semibold d-inline-flex align-items-center gap-1"
                        (click)="exportActiveQuestions(d.department)"
                        [disabled]="d.questionCount === 0"
                        title="Export existing questions for this department"
                      >
                        <i class="bi bi-download"></i>
                        <span>Export (.xlsx)</span>
                      </button>
                      <button
                        class="btn btn-primary btn-sm fw-bold d-inline-flex align-items-center gap-1 shadow-xs"
                        (click)="openUploadModal(d.department)"
                      >
                        <i class="bi bi-cloud-arrow-up-fill"></i>
                        <span>Upload Excel</span>
                      </button>
                    </div>
                  </td>
                </tr>
                <tr *ngIf="filteredDeptStats.length === 0">
                  <td colspan="5" class="text-center py-5 text-muted">
                    <i class="bi bi-search fs-2 d-block mb-2"></i>
                    No departments match your search "{{ deptSearchTerm }}".
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- TAB 2: User Profiles & Registration (Full Width & Clean - Master Admin Only) -->
      <div *ngIf="activeTab === 'user-management' && isFullAdmin">
        <!-- Top Action & Info Header Card -->
        <div class="card border-0 shadow-xs rounded-4 mb-4 bg-white border-start border-4 border-primary">
          <div class="card-body p-4 d-flex flex-wrap align-items-center justify-content-between gap-3">
            <div>
              <div class="d-flex align-items-center gap-2 mb-1">
                <h5 class="fw-bold text-dark mb-0 d-flex align-items-center gap-2">
                  <i class="bi bi-people-fill text-primary"></i> Active User Directory
                </h5>
                <span class="badge bg-primary-subtle text-primary border border-primary-subtle px-2.5 py-1 fw-bold fs-7">
                  {{ employees.length }} Total Accounts
                </span>
              </div>
              <p class="text-muted small mb-0">
                Manage employee profiles, edit contact information, department levels, and add or import user accounts.
              </p>
            </div>

            <!-- Header Quick Action Buttons -->
            <div class="d-flex flex-wrap align-items-center gap-2">
              <button
                class="btn btn-primary btn-sm fw-bold px-3 py-2 shadow-xs d-flex align-items-center gap-1.5 rounded-3"
                (click)="openRegisterUserModal()"
              >
                <i class="bi bi-person-plus-fill"></i>
                <span>Register New User</span>
              </button>

              <button
                class="btn btn-success btn-sm fw-bold px-3 py-2 shadow-xs d-flex align-items-center gap-1.5 rounded-3"
                (click)="openEmpUploadModal()"
              >
                <i class="bi bi-file-earmark-spreadsheet-fill"></i>
                <span>Bulk Upload Excel</span>
              </button>

              <button
                class="btn btn-outline-secondary btn-sm fw-semibold px-3 py-2 shadow-xs d-flex align-items-center gap-1.5 rounded-3"
                (click)="downloadEmployeeTemplate()"
                title="Download Excel Template"
              >
                <i class="bi bi-download"></i>
                <span>Template</span>
              </button>

              <button
                class="btn btn-outline-secondary btn-sm px-2.5 py-2 shadow-xs rounded-3"
                (click)="refreshDashboardData()"
                title="Reload"
              >
                <i class="bi bi-arrow-clockwise"></i>
              </button>
            </div>
          </div>
        </div>

        <!-- Directory Table Card with Advanced Search & Filters -->
        <div class="card border-0 shadow-xs rounded-4">
          <!-- Filters Toolbar -->
          <div class="card-header bg-white py-3 px-4 border-bottom d-flex flex-wrap align-items-center justify-content-between gap-3">
            <div class="d-flex flex-wrap align-items-center gap-2.5">
              <!-- Search box -->
              <div class="input-group input-group-sm" style="width: 280px;">
                <span class="input-group-text bg-light text-muted border-end-0"><i class="bi bi-search"></i></span>
                <input
                  type="text"
                  class="form-control border-start-0 ps-0"
                  placeholder="Search by ID, name, email, designation..."
                  [(ngModel)]="userSearchTerm"
                  (input)="userCurrentPage = 1"
                />
                <button *ngIf="userSearchTerm" class="btn btn-outline-secondary border-start-0" (click)="userSearchTerm = ''; userCurrentPage = 1">
                  <i class="bi bi-x"></i>
                </button>
              </div>

              <!-- Department Filter -->
              <select class="form-select form-select-sm" [(ngModel)]="userDeptFilter" (change)="userCurrentPage = 1" style="width: 190px;">
                <option value="">All Departments</option>
                <option *ngFor="let d of stats?.deptStats" [value]="d.department">{{ d.department }}</option>
              </select>

              <!-- Level Filter -->
              <select class="form-select form-select-sm" [(ngModel)]="userLevelFilter" (change)="userCurrentPage = 1" style="width: 130px;">
                <option value="">All Levels</option>
                <option value="L1">Level L1</option>
                <option value="L2">Level L2</option>
                <option value="L3">Level L3</option>
              </select>

              <!-- Role Filter -->
              <select class="form-select form-select-sm" [(ngModel)]="userRoleFilter" (change)="userCurrentPage = 1" style="width: 150px;">
                <option value="">All Roles</option>
                <option value="EMPLOYEE">EMPLOYEE</option>
                <option value="SUPER_ADMIN">SUPER ADMIN</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </div>

            <!-- Showing Info & Page Size -->
            <div class="d-flex align-items-center gap-2 small text-muted">
              <span>Showing <strong>{{ paginatedEmployees.length }}</strong> of <strong>{{ filteredEmployees.length }}</strong> users</span>
              <select class="form-select form-select-sm py-1 px-2" style="width: 100px;" [(ngModel)]="userPageSize" (change)="userCurrentPage = 1">
                <option [ngValue]="25">25 / page</option>
                <option [ngValue]="50">50 / page</option>
                <option [ngValue]="100">100 / page</option>
                <option [ngValue]="10000">Show All</option>
              </select>
            </div>
          </div>

          <!-- Full Width Table -->
          <div class="card-body p-0">
            <div class="table-responsive">
              <table class="table table-hover align-middle mb-0">
                <thead class="bg-light text-secondary small text-uppercase">
                  <tr>
                    <th class="ps-4 py-3" style="width: 130px;">Employee ID</th>
                    <th class="py-3">Name & Designation</th>
                    <th class="py-3">Contact (Email / Mobile)</th>
                    <th class="py-3">Department</th>
                    <th class="py-3">Level</th>
                    <th class="py-3">Reporting Manager</th>
                    <th class="py-3">Role</th>
                    <th class="pe-4 py-3 text-end" style="min-width: 160px;">Actions</th>
                  </tr>
                </thead>
                <tbody class="small">
                  <tr *ngFor="let emp of paginatedEmployees">
                    <td class="ps-4">
                      <span class="badge bg-light text-dark border font-monospace px-2.5 py-1.5 fs-7">{{ emp.employeeId }}</span>
                    </td>
                    <td>
                      <div class="fw-bold text-dark fs-6">{{ emp.name }}</div>
                      <small class="text-muted" *ngIf="emp.designation">{{ emp.designation }}</small>
                    </td>
                    <td>
                      <div class="text-secondary d-flex align-items-center gap-1.5">
                        <i class="bi bi-envelope text-muted"></i>
                        <span>{{ emp.email }}</span>
                      </div>
                      <small class="text-muted d-flex align-items-center gap-1.5 mt-0.5" *ngIf="emp.mobilePhone">
                        <i class="bi bi-telephone text-muted"></i>
                        <span>{{ emp.mobilePhone }}</span>
                      </small>
                    </td>
                    <td>
                      <span class="badge bg-primary-subtle text-primary border border-primary-subtle px-2.5 py-1.5 fw-semibold">
                        {{ emp.department }}
                      </span>
                    </td>
                    <td>
                      <span class="badge bg-info-subtle text-info-emphasis border border-info-subtle px-2.5 py-1.5 fw-bold">
                        {{ emp.level }}
                      </span>
                    </td>
                    <td>
                      <div class="fw-semibold text-dark" *ngIf="emp.reportingManager">{{ emp.reportingManager }}</div>
                      <small class="text-muted font-monospace" *ngIf="emp.reportingManagerId">ID: {{ emp.reportingManagerId }}</small>
                      <span class="text-muted fst-italic" *ngIf="!emp.reportingManager && !emp.reportingManagerId">—</span>
                    </td>
                    <td>
                      <span class="badge px-2.5 py-1.5 fw-bold" [ngClass]="emp.role === 'ADMIN' ? 'bg-danger text-white' : (emp.role === 'SUPER_ADMIN' ? 'bg-warning text-dark' : 'bg-secondary-subtle text-secondary')">
                        {{ emp.role === 'SUPER_ADMIN' ? 'SUPER ADMIN' : emp.role }}
                      </span>
                    </td>
                    <td class="pe-4 text-end">
                      <div class="d-inline-flex gap-1.5">
                        <!-- Edit Profile Button -->
                        <button
                          class="btn btn-outline-primary btn-sm px-2.5 py-1 fw-semibold d-inline-flex align-items-center gap-1 shadow-xs"
                          (click)="openEditUserModal(emp)"
                          title="Edit User Profile"
                        >
                          <i class="bi bi-pencil-square"></i>
                          <span>Edit</span>
                        </button>

                        <!-- Delete Button -->
                        <button
                          class="btn btn-outline-danger btn-sm px-2 py-1 shadow-xs"
                          *ngIf="!isSystemAdmin(emp)"
                          (click)="onDeleteUser(emp)"
                          title="Delete Account"
                        >
                          <i class="bi bi-trash-fill"></i>
                        </button>

                        <span *ngIf="isSystemAdmin(emp)" class="badge bg-dark align-self-center px-2 py-1.5">
                          System Admin
                        </span>
                      </div>
                    </td>
                  </tr>

                  <tr *ngIf="filteredEmployees.length === 0">
                    <td colspan="8" class="text-center py-5 text-muted">
                      <i class="bi bi-people display-4 d-block mb-2 text-secondary opacity-50"></i>
                      <h6 class="fw-bold text-dark">No User Accounts Found</h6>
                      <p class="small mb-0">No users matched your search filters. Try clearing your filters or register a new user.</p>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- Clean Pagination Bar Footer -->
          <div class="card-footer bg-white py-3 px-4 border-top d-flex flex-wrap align-items-center justify-content-between gap-2" *ngIf="filteredEmployees.length > userPageSize">
            <small class="text-muted fw-semibold">
              Page <strong>{{ userCurrentPage }}</strong> of <strong>{{ userTotalPages }}</strong> ({{ filteredEmployees.length }} total employees)
            </small>

            <div class="btn-group btn-group-sm">
              <button
                class="btn btn-outline-secondary px-3"
                [disabled]="userCurrentPage === 1"
                (click)="userCurrentPage = userCurrentPage - 1"
              >
                <i class="bi bi-chevron-left me-1"></i> Previous
              </button>
              <button
                class="btn btn-outline-secondary px-3"
                [disabled]="userCurrentPage >= userTotalPages"
                (click)="userCurrentPage = userCurrentPage + 1"
              >
                Next <i class="bi bi-chevron-right ms-1"></i>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB: Exam Link & Attempt Access Control -->
      <div *ngIf="activeTab === 'exam-access'">
        <!-- Informational Alert & Action Banners -->
        <div *ngIf="examAccessSuccessMsg" class="alert alert-success py-2.5 px-3 rounded-3 shadow-xs mb-3 d-flex align-items-center justify-content-between">
          <div class="d-flex align-items-center gap-2">
            <i class="bi bi-check-circle-fill text-success fs-5"></i>
            <span>{{ examAccessSuccessMsg }}</span>
          </div>
          <button type="button" class="btn-close btn-sm" (click)="examAccessSuccessMsg = ''"></button>
        </div>

        <div *ngIf="examAccessErrMsg" class="alert alert-danger py-2.5 px-3 rounded-3 shadow-xs mb-3 d-flex align-items-center justify-content-between">
          <div class="d-flex align-items-center gap-2">
            <i class="bi bi-exclamation-triangle-fill text-danger fs-5"></i>
            <span>{{ examAccessErrMsg }}</span>
          </div>
          <button type="button" class="btn-close btn-sm" (click)="examAccessErrMsg = ''"></button>
        </div>

        <!-- Metric KPI Cards for Exam Access -->
        <div class="row g-3 mb-4">
          <div class="col-6 col-md-3">
            <div class="card border-0 shadow-xs rounded-4 p-3 bg-white text-center h-100 border-start border-4 border-secondary">
              <small class="text-muted fw-semibold text-uppercase small mb-1">Eligible Employees</small>
              <div class="fs-3 fw-bold text-dark font-monospace">{{ deptFilteredExamAccessList.length }}</div>
              <small class="text-muted fs-7">total employee accounts</small>
            </div>
          </div>

          <div class="col-6 col-md-3">
            <div class="card border-0 shadow-xs rounded-4 p-3 bg-white text-center h-100 border-start border-4 border-success">
              <small class="text-muted fw-semibold text-uppercase small mb-1">Active Exam Links</small>
              <div class="fs-3 fw-bold text-success font-monospace">{{ countExamStatus('LINK_ACTIVE') }}</div>
              <small class="text-muted fs-7">ready to attempt (1 attempt)</small>
            </div>
          </div>

          <div class="col-6 col-md-3">
            <div class="card border-0 shadow-xs rounded-4 p-3 bg-white text-center h-100 border-start border-4 border-primary">
              <small class="text-muted fw-semibold text-uppercase small mb-1">In-Progress</small>
              <div class="fs-3 fw-bold text-primary font-monospace">{{ countExamStatus('IN_PROGRESS') }}</div>
              <small class="text-muted fs-7">exam currently open</small>
            </div>
          </div>

          <div class="col-6 col-md-3">
            <div class="card border-0 shadow-xs rounded-4 p-3 bg-white text-center h-100 border-start border-4 border-danger">
              <small class="text-muted fw-semibold text-uppercase small mb-1">Attempt Used / Locked</small>
              <div class="fs-3 fw-bold text-danger font-monospace">{{ countExamStatus('LOCKED') }}</div>
              <small class="text-muted fs-7">need re-attempt permission</small>
            </div>
          </div>
        </div>

        <!-- 3-Month Next-Phase Eligibility Banner -->
        <div
          *ngIf="dueNextPhaseCount > 0"
          class="alert alert-info border-info-subtle shadow-xs rounded-4 d-flex align-items-center justify-content-between gap-3 mb-4"
          role="alert"
        >
          <div class="d-flex align-items-center gap-2">
            <i class="bi bi-bell-fill fs-5 text-info-emphasis"></i>
            <div>
              <strong>Next Phase Exam Due (3+ Months Completed):</strong>
              <span>
                {{ dueNextPhaseCount }} employee(s) have completed 3 months since passing their previous phase and are eligible for their next phase exam. Click <strong>"Enable Phase II / Phase III"</strong> next to their name.
              </span>
            </div>
          </div>
          <span class="badge bg-info text-dark fw-bold px-3 py-2">{{ dueNextPhaseCount }} Due</span>
        </div>

        <!-- Main Access Control Table Card -->
        <div class="card border-0 shadow-xs rounded-4">
          <div class="card-header bg-white py-3 border-bottom d-flex flex-wrap align-items-center justify-content-between gap-3">
            <div>
              <h6 class="fw-bold mb-0 text-dark d-flex align-items-center gap-2">
                <i class="bi bi-shield-check text-primary fs-5"></i>
                Exam Link Distribution & Single-Attempt Access Policy
              </h6>
              <small class="text-muted">
                Select users below and click <strong>"Enable"</strong> to grant 1 attempt. If an employee faces an issue or fails to attempt, click <strong>"Grant Re-attempt (+1)"</strong>.
              </small>
            </div>

            <!-- Bulk Multi-Select Actions -->
            <div class="d-flex flex-wrap align-items-center gap-2">
              <button
                class="btn btn-success btn-sm fw-bold shadow-xs d-flex align-items-center gap-1"
                [disabled]="selectedEmpIds.size === 0 || isExamAccessAction"
                (click)="enableSelectedExamLinks()"
              >
                <i class="bi bi-unlock-fill"></i>
                <span>Enable ({{ selectedEmpIds.size }})</span>
              </button>

              <button
                class="btn btn-warning btn-sm fw-bold text-dark shadow-xs d-flex align-items-center gap-1"
                [disabled]="selectedEmpIds.size === 0 || isExamAccessAction"
                (click)="openBulkGrantReattemptModal()"
              >
                <i class="bi bi-arrow-repeat"></i>
                <span>Grant Re-attempt (+1) ({{ selectedEmpIds.size }})</span>
              </button>

              <button
                class="btn btn-outline-danger btn-sm fw-semibold d-flex align-items-center gap-1"
                [disabled]="selectedEmpIds.size === 0 || isExamAccessAction"
                (click)="revokeSelectedExamLinks()"
              >
                <i class="bi bi-slash-circle"></i>
                <span>Revoke</span>
              </button>

              <button class="btn btn-outline-secondary btn-sm" (click)="loadExamAccessList()" title="Reload Roster">
                <i class="bi bi-arrow-clockwise"></i>
              </button>
            </div>
          </div>

          <!-- Filters Row -->
          <div class="p-3 bg-light border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
            <div class="d-flex flex-wrap align-items-center gap-2">
              <div class="input-group input-group-sm" style="width: 240px;">
                <span class="input-group-text bg-white text-muted"><i class="bi bi-search"></i></span>
                <input
                  type="text"
                  class="form-control"
                  placeholder="Search user ID or name..."
                  [(ngModel)]="examAccessSearchTerm"
                />
                <button *ngIf="examAccessSearchTerm" class="btn btn-outline-secondary" (click)="examAccessSearchTerm = ''">
                  <i class="bi bi-x"></i>
                </button>
              </div>

              <!-- Department / Category Filter -->
              <select class="form-select form-select-sm" [(ngModel)]="examAccessDeptFilter" style="width: 210px;" *ngIf="isFullAdmin || (stats?.deptStats?.length > 1)">
                <option value="">All Departments / Categories</option>
                <option *ngFor="let d of stats?.deptStats" [value]="d.department">{{ d.department }}</option>
              </select>
              <span class="badge bg-primary-subtle text-primary border border-primary-subtle px-3 py-1.5 fw-bold" *ngIf="isSuperAdminOrHod">
                <i class="bi bi-people-fill me-1"></i>{{ hodDepartment ? hodDepartment + ' • ' : '' }}My Reporting Team ({{ filteredExamAccessList.length }})
              </span>

              <select class="form-select form-select-sm" [(ngModel)]="examAccessStatusFilter" style="width: 170px;">
                <option value="ALL">All Statuses</option>
                <option value="LINK_ACTIVE">Link Active (1 Attempt)</option>
                <option value="NOT_ASSIGNED">Disabled / Inactive</option>
                <option value="IN_PROGRESS">In-Progress</option>
                <option value="LOCKED">Attempt Used / Locked</option>
                <option value="COMPLETED">Completed</option>
              </select>
            </div>

            <div class="small text-muted fw-semibold">
              Showing {{ filteredExamAccessList.length }} of {{ examAccessList.length }} users &nbsp;|&nbsp;
              <span class="text-primary">{{ selectedEmpIds.size }} selected</span>
            </div>
          </div>

          <div class="card-body p-0">
            <div class="table-responsive">
              <table class="table table-hover align-middle mb-0 small">
                <thead class="bg-light">
                  <tr>
                    <th class="ps-3" style="width: 40px;">
                      <input
                        type="checkbox"
                        class="form-check-input"
                        [checked]="isAllExamSelected()"
                        (change)="toggleSelectAllExam($event)"
                      />
                    </th>
                    <th style="min-width: 130px;">Employee ID</th>
                    <th>Name & Designation</th>
                    <th>Department & Level</th>
                    <th>Link Status</th>
                    <th>Attempts (Used / Max)</th>
                    <th class="pe-3 text-end">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let emp of filteredExamAccessList">
                    <td class="ps-3">
                      <input
                        type="checkbox"
                        class="form-check-input"
                        [checked]="selectedEmpIds.has(emp.employeeId)"
                        (change)="toggleSelectEmp(emp.employeeId)"
                      />
                    </td>
                    <!-- INCREASED FONT SIZE AND BOLD FOR EMPLOYEE ID -->
                    <td>
                      <span class="fw-bold font-monospace text-dark fs-6" style="letter-spacing: 0.5px;">{{ emp.employeeId }}</span>
                    </td>
                    <td>
                      <div class="fw-bold fs-6 text-dark">{{ emp.name }}</div>
                      <small class="text-muted fs-7">{{ emp.designation || emp.email }}</small>
                      <div class="text-muted" style="font-size: 0.72rem;" *ngIf="isFullAdmin && (emp.reportingManager || emp.reportingManagerId)">
                        <i class="bi bi-person-badge text-secondary me-0.5"></i> Mgr: {{ emp.reportingManager || emp.reportingManagerId }}
                      </div>
                    </td>
                    <td>
                      <span class="badge bg-primary-subtle text-primary border border-primary-subtle">{{ emp.department }}</span>
                      <span class="badge bg-info-subtle text-info-emphasis border border-info-subtle ms-1" *ngIf="emp.level">{{ emp.level }}</span>
                    </td>
                    <td>
                      <span *ngIf="emp.examAccess?.computedStatus === 'LINK_ACTIVE'" class="badge bg-success-subtle text-success border border-success-subtle px-2.5 py-1 fw-bold">
                        <i class="bi bi-check-circle-fill me-1"></i> LINK ACTIVE
                      </span>
                      <span *ngIf="emp.examAccess?.computedStatus === 'IN_PROGRESS'" class="badge bg-primary-subtle text-primary border border-primary-subtle px-2.5 py-1 fw-bold">
                        <i class="bi bi-play-circle-fill me-1"></i> IN PROGRESS
                      </span>
                      <span *ngIf="emp.examAccess?.computedStatus === 'LOCKED'" class="badge bg-danger-subtle text-danger border border-danger-subtle px-2.5 py-1 fw-bold">
                        <i class="bi bi-lock-fill me-1"></i> ATTEMPT USED
                      </span>
                      <span *ngIf="emp.examAccess?.computedStatus === 'COMPLETED'" class="badge bg-dark text-white px-2.5 py-1 fw-bold">
                        <i class="bi bi-check2-all me-1"></i> COMPLETED
                      </span>
                      <span *ngIf="emp.examAccess?.computedStatus === 'NOT_ASSIGNED'" class="badge bg-secondary-subtle text-secondary px-2.5 py-1 fw-bold">
                        <i class="bi bi-dash-circle me-1"></i> DISABLED
                      </span>
                      <span *ngIf="emp.dueForNextPhase" class="badge bg-info-subtle text-info-emphasis border border-info-subtle px-2 py-1 ms-1 fw-bold">
                        <i class="bi bi-calendar-check me-1"></i> {{ emp.nextPhaseLabel }} Due (3+ Mos)
                      </span>
                    </td>
                    <td>
                      <div>
                        <span class="font-monospace fw-bold fs-7" [ngClass]="emp.examAccess?.attemptsUsed >= emp.examAccess?.attemptsAllowed && emp.examAccess?.attemptsAllowed > 0 ? 'text-danger' : 'text-dark'">
                          {{ emp.examAccess?.attemptsUsed || 0 }} / {{ emp.examAccess?.attemptsAllowed || 0 }}
                        </span>
                      </div>
                      <!-- Display reason if re-attempt was authorized with comment -->
                      <div *ngIf="emp.examAccess?.reattemptReason" class="mt-1 small text-muted" style="font-size: 0.73rem; max-width: 220px;" [title]="'Re-attempt Reason: ' + emp.examAccess?.reattemptReason">
                        <i class="bi bi-chat-quote-fill text-warning me-1"></i>
                        <span class="fst-italic text-truncate d-inline-block align-bottom" style="max-width: 190px;">{{ emp.examAccess?.reattemptReason }}</span>
                      </div>
                    </td>
                    <td class="pe-3 text-end">
                      <div class="d-inline-flex gap-1">
                        <!-- Enable Next Phase button (3+ months completed since last PASSED phase) -->
                        <button
                          class="btn btn-info btn-sm text-dark px-2.5 py-1 fw-bold shadow-xs"
                          *ngIf="!emp.examAccess?.isLinkActive && emp.dueForNextPhase"
                          (click)="enableExamLinkSingle(emp)"
                          [title]="'Enable ' + emp.nextPhaseLabel + ' exam link (3+ months completed)'"
                        >
                          <i class="bi bi-unlock-fill me-1"></i> Enable {{ emp.nextPhaseLabel }}
                        </button>

                        <!-- Enable button (when link inactive AND no attempts used) -->
                        <button
                          class="btn btn-success btn-sm px-2.5 py-1 fw-bold shadow-xs"
                          *ngIf="!emp.examAccess?.isLinkActive && !emp.dueForNextPhase && (!emp.examAccess?.attemptsUsed || emp.examAccess?.attemptsUsed === 0)"
                          (click)="enableExamLinkSingle(emp)"
                          title="Enable exam link for 1 attempt"
                        >
                          <i class="bi bi-unlock-fill me-1"></i> Enable
                        </button>

                        <!-- Grant Re-attempt (+1) button (Super Admin: max 1 time; Master Admin: multiple times) -->
                        <button
                          class="btn btn-warning btn-sm text-dark px-2.5 py-1 fw-bold shadow-xs"
                          *ngIf="emp.examAccess?.attemptsUsed > 0 && !emp.dueForNextPhase && canGrantReattempt(emp)"
                          (click)="openGrantReattemptModal(emp)"
                          title="Grant permission for 1 more attempt (comment required)"
                        >
                          <i class="bi bi-arrow-repeat me-1"></i> Grant Re-attempt (+1)
                        </button>
                        <span
                          *ngIf="emp.examAccess?.attemptsUsed > 0 && !emp.dueForNextPhase && !canGrantReattempt(emp)"
                          class="badge bg-secondary-subtle text-secondary border px-2 py-1"
                        >
                          1 Attempt Used
                        </span>

                        <!-- Revoke button (when link active) -->
                        <button
                          class="btn btn-outline-danger btn-sm px-2.5 py-1 fw-semibold shadow-xs"
                          *ngIf="emp.examAccess?.isLinkActive"
                          (click)="revokeExamLinkSingle(emp)"
                          title="Revoke Exam Access"
                        >
                          <i class="bi bi-slash-circle me-1"></i> Revoke
                        </button>
                      </div>
                    </td>
                  </tr>
                  <tr *ngIf="filteredExamAccessList.length === 0">
                    <td colspan="7" class="text-center py-5 text-muted">
                      <i class="bi bi-search fs-2 d-block mb-2"></i>
                      No employees match the selected criteria.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB 4: Exam Results (Month-wise Collapsible Folders) -->
      <div *ngIf="activeTab === 'attempts'" class="card border-0 shadow-xs rounded-4">
        <div class="card-header bg-white py-3 border-bottom d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h6 class="fw-bold mb-0 text-dark">
            <i class="bi bi-journal-check me-2 text-primary"></i>
            {{ isSuperAdminOrHod ? 'Team Employee Exam Results' : 'Employee Exam Results' }} ({{ allAttempts.length }})
          </h6>
          <div class="d-flex flex-wrap align-items-center gap-2">
            <button
              type="button"
              class="btn btn-outline-primary btn-sm fw-bold shadow-xs"
              [disabled]="allAttempts.length === 0 || isExportingResults"
              (click)="exportResultsExcel('all')"
              title="Export all exam results to Excel (.xlsx)"
            >
              <i class="bi me-1" [ngClass]="isExportingResults ? 'bi-hourglass-split' : 'bi-file-earmark-excel-fill'"></i>
              {{ isExportingResults ? 'Exporting...' : 'Export All Excel (.xlsx)' }}
            </button>
            <button
              type="button"
              class="btn btn-success btn-sm fw-bold shadow-xs"
              [disabled]="selectedPassedAttemptIds.size === 0 || isDownloadingZip"
              (click)="downloadSelectedCertificatesZip()"
              title="Download all selected PASSED certificates in a single ZIP folder"
            >
              <i class="bi me-1" [ngClass]="isDownloadingZip ? 'bi-hourglass-split' : 'bi-file-earmark-zip-fill'"></i>
              {{ isDownloadingZip ? 'Preparing ZIP...' : 'Download Selected Certificates (' + selectedPassedAttemptIds.size + ')' }}
            </button>
          </div>
        </div>

        <div class="card-body p-3">
          <div *ngIf="resultMonthFolders.length === 0 && !isDataLoading" class="text-center py-4 text-muted">
            No exam submissions recorded yet.
          </div>

          <div *ngFor="let mf of resultMonthFolders" class="border rounded-3 mb-3 overflow-hidden shadow-xs">
            <!-- Collapsible Month Folder Header -->
            <div
              class="px-3 py-2.5 bg-light d-flex flex-wrap align-items-center justify-content-between gap-2"
              style="cursor: pointer;"
              (click)="toggleMonthFolder(mf.key)"
            >
              <div class="d-flex align-items-center gap-2">
                <i
                  class="bi fs-5"
                  [ngClass]="isMonthExpanded(mf.key) ? 'bi-folder2-open text-primary' : 'bi-folder-fill text-warning'"
                ></i>
                <span class="fw-bold text-dark">{{ mf.label }}</span>
                <span class="badge bg-secondary-subtle text-secondary border px-2 py-1">
                  {{ mf.count }} {{ mf.count === 1 ? 'Result' : 'Results' }}
                </span>
                <span *ngIf="mf.passedCount > 0" class="badge bg-success-subtle text-success border border-success-subtle px-2 py-1">
                  {{ mf.passedCount }} Passed
                </span>
              </div>

              <div class="d-flex align-items-center gap-2" (click)="$event.stopPropagation()">
                <button
                  type="button"
                  class="btn btn-outline-primary btn-sm px-2.5 py-1 fw-semibold bg-white"
                  [disabled]="isExportingResults"
                  (click)="exportResultsExcel(mf.key)"
                  title="Export {{ mf.label }} results to Excel (.xlsx)"
                >
                  <i class="bi bi-file-earmark-excel me-1"></i>Export Excel
                </button>
                <button
                  type="button"
                  class="btn btn-sm px-3 py-1 fw-bold"
                  [ngClass]="isMonthExpanded(mf.key) ? 'btn-secondary' : 'btn-primary'"
                  (click)="toggleMonthFolder(mf.key)"
                >
                  <i class="bi me-1" [ngClass]="isMonthExpanded(mf.key) ? 'bi-eye-slash' : 'bi-eye'"></i>
                  {{ isMonthExpanded(mf.key) ? 'Hide' : 'View' }}
                </button>
              </div>
            </div>

            <!-- Month Folder Body (Shown only when View is clicked) -->
            <div *ngIf="isMonthExpanded(mf.key)" class="table-responsive border-top bg-white">
              <table class="table table-hover align-middle mb-0 small">
                <thead class="bg-light">
                  <tr>
                    <th class="ps-3" style="width: 36px;">
                      <input
                        type="checkbox"
                        class="form-check-input"
                        [checked]="isMonthAllPassedSelected(mf)"
                        (change)="toggleSelectMonthPassed(mf, $event)"
                        title="Select all PASSED certificates in {{ mf.label }}"
                      />
                    </th>
                    <th>Employee</th>
                    <th>ID</th>
                    <th>Department</th>
                    <th>Level</th>
                    <th>Score</th>
                    <th>Percentage</th>
                    <th>Status</th>
                    <th>Date</th>
                    <th class="pe-3 text-end">Report & Certificate</th>
                  </tr>
                </thead>
                <tbody>
                  <ng-container *ngFor="let group of mf.groups">
                    <tr [class.table-active]="group.expanded">
                      <td class="ps-3">
                        <input
                          *ngIf="group.latestAttempt.status === 'PASSED'"
                          type="checkbox"
                          class="form-check-input"
                          [checked]="selectedPassedAttemptIds.has(group.latestAttempt._id)"
                          (change)="toggleAttemptSelection(group.latestAttempt._id)"
                        />
                      </td>
                      <td class="fw-bold">
                        <div class="d-flex align-items-center gap-2">
                          <span>{{ group.employeeName }}</span>
                          <button
                            *ngIf="group.attempts.length > 1"
                            type="button"
                            class="btn btn-outline-primary btn-sm py-0 px-2 rounded-pill fw-semibold"
                            style="font-size: 0.72rem;"
                            (click)="group.expanded = !group.expanded"
                            title="Click to expand all attempts by this employee"
                          >
                            <i class="bi me-1" [ngClass]="group.expanded ? 'bi-chevron-up' : 'bi-folder2-open'"></i>
                            {{ group.attempts.length }} Attempts
                          </button>
                        </div>
                      </td>
                      <td><code>{{ group.employeeId }}</code></td>
                      <td><span class="badge bg-primary-subtle text-primary border border-primary-subtle">{{ group.latestAttempt.department }}</span></td>
                      <td><span class="badge bg-info-subtle text-info-emphasis border border-info-subtle">{{ group.latestAttempt.level }}</span></td>
                      <td class="fw-bold">{{ group.latestAttempt.score }} / {{ group.latestAttempt.totalQuestions }}</td>
                      <td>{{ group.latestAttempt.percentage }}%</td>
                      <td>
                        <span class="badge px-2.5 py-1" [ngClass]="group.latestAttempt.status === 'PASSED' ? 'bg-success' : 'bg-danger'">
                          {{ group.latestAttempt.status }}
                        </span>
                      </td>
                      <td class="text-muted small">{{ group.latestAttempt.completedAt | date: 'short' }}</td>
                      <td class="pe-3 text-end">
                        <div class="d-inline-flex align-items-center gap-1 flex-wrap justify-content-end">
                          <a
                            [routerLink]="['/result', group.latestAttempt._id]"
                            class="btn btn-outline-primary btn-sm px-2 py-1 fw-semibold"
                            title="View full question-by-question exam report"
                          >
                            <i class="bi bi-file-earmark-bar-graph me-1"></i>Report
                          </a>
                          <button
                            *ngIf="group.latestAttempt.proctoringSnapshots?.length > 0"
                            class="btn btn-outline-info btn-sm px-2 py-1"
                            (click)="openSnapshotsModal(group.latestAttempt)"
                            title="View captured proctoring snapshots"
                          >
                            <i class="bi bi-camera-video me-1"></i>{{ group.latestAttempt.proctoringSnapshots.length }} Photos
                          </button>
                          <div *ngIf="group.latestAttempt.status === 'PASSED'" class="d-inline-flex align-items-center gap-1 flex-wrap">
                            <button
                              class="btn btn-primary btn-sm px-2 py-1 fw-semibold"
                              (click)="openCertificateModal(group.latestAttempt)"
                              title="Open & download certificate"
                            >
                              <i class="bi bi-patch-check-fill me-1"></i>Certificate
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>

                    <!-- Expanded Previous Attempts Sub-Rows (when employee wrote > 1 time) -->
                    <ng-container *ngIf="group.expanded">
                      <tr *ngFor="let attempt of group.attempts; let idx = index" class="bg-light">
                        <td class="ps-3">
                          <input
                            *ngIf="attempt.status === 'PASSED'"
                            type="checkbox"
                            class="form-check-input"
                            [checked]="selectedPassedAttemptIds.has(attempt._id)"
                            (change)="toggleAttemptSelection(attempt._id)"
                          />
                        </td>
                        <td class="ps-4 text-muted">
                          <i class="bi bi-arrow-return-right me-1"></i>
                          Attempt #{{ group.attempts.length - idx }}
                          <span *ngIf="idx === 0" class="badge bg-primary-subtle text-primary ms-1">Latest</span>
                        </td>
                        <td><code>{{ attempt.employeeId }}</code></td>
                        <td><span class="badge bg-primary-subtle text-primary border border-primary-subtle">{{ attempt.department }}</span></td>
                        <td><span class="badge bg-info-subtle text-info-emphasis border border-info-subtle">{{ attempt.level }}</span></td>
                        <td class="fw-bold">{{ attempt.score }} / {{ attempt.totalQuestions }}</td>
                        <td>{{ attempt.percentage }}%</td>
                        <td>
                          <span class="badge px-2.5 py-1" [ngClass]="attempt.status === 'PASSED' ? 'bg-success' : 'bg-danger'">
                            {{ attempt.status }}
                          </span>
                        </td>
                        <td class="text-muted small">{{ attempt.completedAt | date: 'short' }}</td>
                        <td class="pe-3 text-end">
                          <div class="d-inline-flex align-items-center gap-1 flex-wrap justify-content-end">
                            <a
                              [routerLink]="['/result', attempt._id]"
                              class="btn btn-outline-primary btn-sm px-2 py-1 fw-semibold"
                              title="View full exam report"
                            >
                              <i class="bi bi-file-earmark-bar-graph me-1"></i>Report
                            </a>
                            <button
                              *ngIf="attempt.proctoringSnapshots?.length > 0"
                              class="btn btn-outline-info btn-sm px-2 py-1"
                              (click)="openSnapshotsModal(attempt)"
                            >
                              <i class="bi bi-camera-video me-1"></i>{{ attempt.proctoringSnapshots.length }} Photos
                            </button>
                            <div *ngIf="attempt.status === 'PASSED'" class="d-inline-flex align-items-center gap-1 flex-wrap">
                              <button
                                class="btn btn-primary btn-sm px-2 py-1 fw-semibold"
                                (click)="openCertificateModal(attempt)"
                                title="Open & download certificate"
                              >
                                <i class="bi bi-patch-check-fill me-1"></i>Certificate
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    </ng-container>
                  </ng-container>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Certificate Preview Modal (HOD Only) -->
    <div class="modal fade show d-block bg-dark bg-opacity-50" tabIndex="-1" *ngIf="showCertificateModal" style="z-index: 1065;">
      <div class="modal-dialog modal-dialog-centered modal-xl">
        <div class="modal-content rounded-4 border-0 shadow-lg">
          <div class="modal-header bg-dark text-white py-3 px-4 rounded-top-4">
            <h5 class="modal-title fw-bold fs-6 d-flex align-items-center gap-2">
              <i class="bi bi-award-fill text-warning fs-5"></i>
              Certificate: {{ certificateModalAttempt?.employeeName }} ({{ certificateModalAttempt?.employeeId }})
            </h5>
            <button type="button" class="btn-close btn-close-white" (click)="showCertificateModal = false"></button>
          </div>
          <div class="modal-body p-4 text-center bg-light">
            <div *ngIf="isGeneratingCertPreview" class="py-5">
              <div class="spinner-border text-primary"></div>
              <p class="small text-muted mt-2 mb-0">Generating certificate preview...</p>
            </div>
            <img
              *ngIf="!isGeneratingCertPreview && certificatePreviewUrl"
              [src]="certificatePreviewUrl"
              class="img-fluid rounded-3 shadow border"
              style="max-height: 70vh;"
              alt="Certificate Preview"
            />
          </div>
          <div class="modal-footer bg-white rounded-bottom-4 d-flex justify-content-between">
            <span class="small text-muted">
              <i class="bi bi-person-badge me-1"></i>
              {{ certificateModalAttempt?.certificatePhotoUrl ? 'Candidate photo included' : 'No candidate photo uploaded yet' }}
            </span>
            <div class="d-flex gap-2">
              <button type="button" class="btn btn-outline-secondary btn-sm px-3" (click)="showCertificateModal = false">
                Close
              </button>
              <button
                type="button"
                class="btn btn-success btn-sm px-4 fw-bold"
                (click)="downloadSingleCertificate(certificateModalAttempt)"
              >
                <i class="bi bi-download me-1"></i> Download PNG
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Proctoring Snapshots Modal -->
    <div class="modal fade show d-block bg-dark bg-opacity-50" tabIndex="-1" *ngIf="showSnapshotsModal" style="z-index: 1065;">
      <div class="modal-dialog modal-dialog-centered modal-lg">
        <div class="modal-content rounded-4 border-0 shadow-lg">
          <div class="modal-header bg-dark text-white py-3 px-4 rounded-top-4">
            <h5 class="modal-title fw-bold fs-6 d-flex align-items-center gap-2">
              <i class="bi bi-camera-video-fill text-info fs-5"></i>
              Proctoring Snapshots: {{ snapshotAttempt?.employeeName }} ({{ snapshotAttempt?.employeeId }})
            </h5>
            <button type="button" class="btn-close btn-close-white" (click)="showSnapshotsModal = false"></button>
          </div>
          <div class="modal-body p-4">
            <div class="row g-3">
              <div class="col-6 col-md-4" *ngFor="let snap of snapshotAttempt?.proctoringSnapshots; let i = index">
                <div class="border rounded-3 p-1.5 bg-light text-center">
                  <img [src]="resolveSnapUrl(snap)" class="img-fluid rounded-2" style="max-height: 180px; object-fit: cover;" alt="Snapshot {{ i + 1 }}" />
                  <small class="text-muted d-block mt-1">Snapshot #{{ i + 1 }}</small>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Question Bank Password Modal -->
    <div class="modal fade show d-block bg-dark bg-opacity-50" tabIndex="-1" *ngIf="showQbPasswordModal" style="z-index: 1065;">
      <div class="modal-dialog modal-dialog-centered modal-sm">
        <div class="modal-content rounded-4 border-0 shadow-lg">
          <div class="modal-header bg-dark text-white py-3 px-4 rounded-top-4">
            <h5 class="modal-title fw-bold fs-6 d-flex align-items-center gap-2">
              <i class="bi bi-shield-lock-fill text-warning fs-5"></i>
              Question Bank Password
            </h5>
            <button type="button" class="btn-close btn-close-white" (click)="closeQbPasswordModal()"></button>
          </div>
          <div class="modal-body p-4">
            <p class="small text-muted mb-3">
              Enter the Question Bank password to
              <strong class="text-dark">{{ getPendingQbActionLabel() }}</strong>
              for <span class="badge bg-primary-subtle text-primary">{{ pendingQbAction?.dept }}</span>.
            </p>

            <div *ngIf="qbPasswordErr" class="alert alert-danger py-2 px-3 small mb-3">
              <i class="bi bi-exclamation-triangle-fill me-1"></i>{{ qbPasswordErr }}
            </div>

            <div class="mb-3">
              <label class="form-label fw-semibold small">Password</label>
              <div class="input-group input-group-sm">
                <input
                  [type]="showQbPasswordText ? 'text' : 'password'"
                  class="form-control"
                  [(ngModel)]="qbPasswordInput"
                  placeholder="Enter Question Bank password"
                  autocomplete="new-password"
                  (keyup.enter)="confirmQbPassword()"
                />
                <button
                  type="button"
                  class="btn btn-outline-secondary"
                  (click)="showQbPasswordText = !showQbPasswordText"
                  title="Show/Hide Password"
                >
                  <i class="bi" [ngClass]="showQbPasswordText ? 'bi-eye-slash' : 'bi-eye'"></i>
                </button>
              </div>
            </div>

            <div class="d-flex justify-content-end gap-2">
              <button type="button" class="btn btn-outline-secondary btn-sm px-3" (click)="closeQbPasswordModal()">
                Cancel
              </button>
              <button
                type="button"
                class="btn btn-primary btn-sm px-3 fw-bold"
                [disabled]="isVerifyingQbPassword || !qbPasswordInput.trim()"
                (click)="confirmQbPassword()"
              >
                <span *ngIf="isVerifyingQbPassword" class="spinner-border spinner-border-sm me-1"></span>
                <span>{{ isVerifyingQbPassword ? 'Verifying...' : 'Unlock' }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Upload Question File Modal -->
    <div class="modal fade show d-block bg-dark bg-opacity-50" tabIndex="-1" *ngIf="showUploadModal" style="z-index: 1055;">
      <div class="modal-dialog modal-dialog-centered modal-lg">
        <div class="modal-content rounded-4 border-0 shadow-lg">
          <div class="modal-header bg-primary text-white py-3 px-4 rounded-top-4">
            <h5 class="modal-title fw-bold fs-6 d-flex align-items-center gap-2">
              <i class="bi bi-cloud-arrow-up-fill fs-5"></i>
              Upload Questions for {{ selectedDepartment }}
            </h5>
            <button type="button" class="btn-close btn-close-white" (click)="closeUploadModal()"></button>
          </div>
          <div class="modal-body p-4">
            <div *ngIf="uploadSuccessMsg" class="alert alert-success py-2 px-3 small alert-dismissible fade show">
              <i class="bi bi-check-circle-fill me-1"></i>{{ uploadSuccessMsg }}
            </div>

            <div *ngIf="uploadErrMsg" class="alert alert-danger py-2 px-3 small alert-dismissible fade show">
              <i class="bi bi-exclamation-triangle-fill me-1"></i>{{ uploadErrMsg }}
            </div>

            <div class="mb-3">
              <label class="form-label fw-semibold small">Upload Mode</label>
              <select class="form-select form-select-sm" [(ngModel)]="uploadMode">
                <option value="REPLACE">REPLACE (Overwrite existing questions for {{ selectedDepartment }})</option>
                <option value="APPEND">APPEND (Add new questions to existing bank)</option>
              </select>
            </div>

            <div class="mb-3">
              <label class="form-label fw-semibold small">1. Select Excel File (.xlsx or .xls)</label>
              <input type="file" class="form-control form-control-sm" (change)="onFileSelected($event)" accept=".xlsx, .xls" />
            </div>

            <div class="p-2.5 border border-2 border-dashed rounded-3 bg-light text-center small mb-3">
              <i class="bi bi-file-earmark-excel fs-4 text-primary d-block mb-1"></i>
              <strong>{{ selectedFile ? selectedFile.name : 'No Excel file chosen yet' }}</strong>
            </div>

            <!-- Optional High-Resolution Question Images + Lossless Cropper -->
            <div class="mb-3 p-3 border rounded-3 bg-light">
              <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                <div>
                  <label class="form-label fw-semibold small mb-0">
                    2. Attach High-Res Question Images (Optional — Zero Quality Loss)
                  </label>
                  <div class="text-muted" style="font-size: 0.75rem;">
                    Put the image filename (e.g. <code>q1.png</code>) in Excel&apos;s Picture column, or paste directly inside Excel. You can crop attached images below at 100% original resolution.
                  </div>
                </div>
                <label class="btn btn-sm btn-outline-primary fw-semibold mb-0 cursor-pointer">
                  <i class="bi bi-images me-1"></i> Add Images
                  <input type="file" class="d-none" multiple accept="image/*" (change)="onQuestionImagesSelected($event)" />
                </label>
              </div>

              <div *ngIf="attachedUploadImages.length > 0" class="d-flex flex-column gap-2 mt-2" style="max-height: 190px; overflow-y: auto;">
                <div
                  *ngFor="let imgItem of attachedUploadImages; let idx = index"
                  class="d-flex align-items-center justify-content-between gap-2 p-2 bg-white border rounded-3"
                >
                  <div class="d-flex align-items-center gap-2 overflow-hidden">
                    <img [src]="imgItem.previewUrl" alt="Preview" class="rounded border" style="width: 46px; height: 36px; object-fit: contain; background: #f8fafc;" />
                    <div class="overflow-hidden">
                      <div class="fw-semibold small text-truncate">{{ imgItem.file.name }}</div>
                      <div class="text-muted" style="font-size: 0.72rem;">
                        {{ imgItem.width }} &times; {{ imgItem.height }} px
                        <span *ngIf="imgItem.isCropped" class="badge bg-success-subtle text-success border border-success-subtle ms-1">Cropped (Full Quality)</span>
                      </div>
                    </div>
                  </div>
                  <div class="d-flex align-items-center gap-1 flex-shrink-0">
                    <button type="button" class="btn btn-xs btn-outline-primary px-2 py-1" style="font-size: 0.75rem;" (click)="openCropModal(idx)">
                      <i class="bi bi-crop me-1"></i>Crop
                    </button>
                    <button *ngIf="imgItem.isCropped" type="button" class="btn btn-xs btn-outline-secondary px-2 py-1" style="font-size: 0.75rem;" (click)="resetImageCrop(idx)" title="Restore original image">
                      Reset
                    </button>
                    <button type="button" class="btn btn-xs btn-outline-danger px-2 py-1" style="font-size: 0.75rem;" (click)="removeAttachedImage(idx)" title="Remove image">
                      <i class="bi bi-x-lg"></i>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <button
              class="btn btn-primary w-100 fw-bold py-2 shadow-xs d-flex align-items-center justify-content-center gap-1"
              [disabled]="!selectedFile || isUploading"
              (click)="uploadTemplateFile()"
            >
              <span *ngIf="isUploading" class="spinner-border spinner-border-sm me-1"></span>
              <i *ngIf="!isUploading" class="bi bi-check2-circle me-1"></i>
              <span>{{ isUploading ? 'Importing Questions...' : 'Import Question File' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Lossless Full-Resolution Image Cropper Modal -->
    <div class="modal fade show d-block bg-dark bg-opacity-75" tabIndex="-1" *ngIf="showCropModal && activeCropImage" style="z-index: 1070;">
      <div class="modal-dialog modal-dialog-centered modal-xl">
        <div class="modal-content rounded-4 border-0 shadow-lg overflow-hidden">
          <div class="modal-header bg-dark text-white py-3 px-4">
            <h5 class="modal-title fw-bold fs-6 d-flex align-items-center gap-2">
              <i class="bi bi-crop text-info"></i>
              Lossless Crop — {{ activeCropImage.file.name }}
              <span class="badge bg-secondary fw-normal">Original: {{ activeCropImage.width }} &times; {{ activeCropImage.height }} px</span>
            </h5>
            <button type="button" class="btn-close btn-close-white" (click)="closeCropModal()"></button>
          </div>
          <div class="modal-body p-3 bg-secondary bg-opacity-10 text-center">
            <div class="small text-muted mb-2">
              Click and drag on the image below to select the area to keep. Cropping runs at <strong>100% native pixel resolution</strong> (lossless PNG).
            </div>
            <div
              class="position-relative d-inline-block user-select-none border rounded bg-white shadow-sm"
              style="touch-action: none; cursor: crosshair; max-width: 100%;"
              (pointerdown)="onCropPointerDown($event)"
              (pointermove)="onCropPointerMove($event)"
              (pointerup)="onCropPointerUp()"
              (pointercancel)="onCropPointerUp()"
            >
              <img
                #cropPreviewImg
                [src]="cropSourceUrl"
                alt="Crop Target"
                draggable="false"
                style="max-width: 82vw; max-height: 60vh; display: block; object-fit: contain;"
              />
              <div
                *ngIf="cropSelection"
                class="position-absolute border border-2 border-info"
                [style.left.px]="cropSelection.x"
                [style.top.px]="cropSelection.y"
                [style.width.px]="cropSelection.w"
                [style.height.px]="cropSelection.h"
                style="box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.55); pointer-events: none;"
              ></div>
            </div>
            <div class="mt-2 small fw-semibold text-primary" *ngIf="cropOutputSize">
              Cropped output size: {{ cropOutputSize.width }} &times; {{ cropOutputSize.height }} px (Full Quality)
            </div>
          </div>
          <div class="modal-footer bg-white justify-content-between">
            <button type="button" class="btn btn-outline-secondary btn-sm" (click)="clearCropSelection()">
              Reset Selection (Full Image)
            </button>
            <div class="d-flex gap-2">
              <button type="button" class="btn btn-outline-secondary btn-sm px-3" (click)="closeCropModal()">Cancel</button>
              <button
                type="button"
                class="btn btn-success btn-sm fw-bold px-4"
                [disabled]="!cropSelection || cropSelection.w < 10 || cropSelection.h < 10"
                (click)="applyFullResCrop()"
              >
                <i class="bi bi-check2-circle me-1"></i> Apply Crop (Full Quality)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Bulk Upload Employee Accounts Modal -->
    <div class="modal fade show d-block bg-dark bg-opacity-50" tabIndex="-1" *ngIf="showEmpUploadModal" style="z-index: 1055;">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content rounded-4 border-0 shadow-lg">
          <div class="modal-header bg-success text-white py-3 px-4 rounded-top-4">
            <h5 class="modal-title fw-bold fs-6 d-flex align-items-center gap-2">
              <i class="bi bi-people-fill fs-5"></i>
              Bulk Import Employee User Accounts
            </h5>
            <button type="button" class="btn-close btn-close-white" (click)="showEmpUploadModal = false"></button>
          </div>
          <div class="modal-body p-4">
            <div *ngIf="empUploadSuccessMsg" class="alert alert-success py-2 px-3 small alert-dismissible fade show">
              <i class="bi bi-check-circle-fill me-1"></i>{{ empUploadSuccessMsg }}
            </div>

            <div *ngIf="empUploadErrMsg" class="alert alert-danger py-2 px-3 small alert-dismissible fade show">
              <i class="bi bi-exclamation-triangle-fill me-1"></i>{{ empUploadErrMsg }}
            </div>

            <div class="p-3 bg-light rounded-3 mb-3 border">
              <small class="fw-bold text-dark d-block mb-1">Supported Excel Format (9 Columns):</small>
              <code class="d-block small text-muted">Employee Number | Display Name | Department | Designation | Level | Mobile Phone | Work Email | Reporting Manager | Reporting Manager ID</code>
              <small class="d-block text-secondary mt-1" style="font-size: 0.75rem;">
                Assessment Levels: 0, 1, 2 = <strong>L1</strong> &bull; 3, 4 = <strong>L2</strong> &bull; 5, 6, 7+ = <strong>L3</strong> &bull; Reporting Managers are designated as <strong>Super Admin</strong>
              </small>
            </div>

            <div class="mb-3">
              <label class="form-label fw-semibold small">Select Employee Excel File (.xlsx)</label>
              <input type="file" class="form-control form-control-sm" (change)="onEmpFileSelected($event)" accept=".xlsx, .xls" />
            </div>

            <div class="p-3 border border-2 border-dashed rounded-3 bg-light text-center small mb-3">
              <i class="bi bi-file-earmark-spreadsheet fs-3 text-success d-block mb-1"></i>
              <strong>{{ selectedEmpFile ? selectedEmpFile.name : 'No file chosen yet' }}</strong>
            </div>

            <button
              class="btn btn-success w-100 fw-bold py-2 shadow-xs d-flex align-items-center justify-content-center gap-1"
              [disabled]="!selectedEmpFile || isEmpUploading"
              (click)="uploadEmployeeExcel()"
            >
              <span *ngIf="isEmpUploading" class="spinner-border spinner-border-sm me-1"></span>
              <i *ngIf="!isEmpUploading" class="bi bi-check2-circle me-1"></i>
              <span>{{ isEmpUploading ? 'Importing Employee Accounts...' : 'Import Employee Accounts' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Edit Employee Profile Modal -->
    <div class="modal fade show d-block bg-dark bg-opacity-50" tabIndex="-1" *ngIf="showEditUserModal" style="z-index: 1055;">
      <div class="modal-dialog modal-dialog-centered modal-lg">
        <div class="modal-content rounded-4 border-0 shadow-lg">
          <div class="modal-header bg-primary text-white py-3 px-4 rounded-top-4">
            <h5 class="modal-title fw-bold fs-6 d-flex align-items-center gap-2">
              <i class="bi bi-person-gear fs-5"></i>
              Edit Employee Profile: {{ editingEmployee?.name }} ({{ editingEmployee?.employeeId }})
            </h5>
            <button type="button" class="btn-close btn-close-white" (click)="showEditUserModal = false"></button>
          </div>
          <div class="modal-body p-4">
            <div *ngIf="editUserSuccess" class="alert alert-success py-2.5 px-3 small alert-dismissible fade show rounded-3 mb-3">
              <i class="bi bi-check-circle-fill me-1"></i>{{ editUserSuccess }}
            </div>

            <div *ngIf="editUserErr" class="alert alert-danger py-2.5 px-3 small alert-dismissible fade show rounded-3 mb-3">
              <i class="bi bi-exclamation-triangle-fill me-1"></i>{{ editUserErr }}
            </div>

            <form (ngSubmit)="onSaveEditUser()" *ngIf="editingEmployee" autocomplete="off">
              <div class="row g-3 mb-3">
                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-muted">Employee ID (Fixed)</label>
                  <input type="text" class="form-control form-control-sm bg-light fw-bold font-monospace" [value]="editingEmployee.employeeId" disabled />
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Full Name *</label>
                  <input type="text" class="form-control form-control-sm" [(ngModel)]="editingEmployee.name" name="editName" required autocomplete="off" />
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Work Email *</label>
                  <input type="email" class="form-control form-control-sm" [(ngModel)]="editingEmployee.email" name="editEmail" required autocomplete="off" />
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Designation</label>
                  <input type="text" class="form-control form-control-sm" [(ngModel)]="editingEmployee.designation" name="editDesignation" autocomplete="off" />
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Department *</label>
                  <select class="form-select form-select-sm" [(ngModel)]="editingEmployee.department" name="editDept" required>
                    <option *ngFor="let d of stats?.deptStats" [value]="d.department">{{ d.department }}</option>
                  </select>
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Level *</label>
                  <select class="form-select form-select-sm" [(ngModel)]="editingEmployee.level" name="editLevel" required>
                    <option value="L1">Level L1</option>
                    <option value="L2">Level L2</option>
                    <option value="L3">Level L3</option>
                  </select>
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Mobile Phone</label>
                  <input type="text" class="form-control form-control-sm" [(ngModel)]="editingEmployee.mobilePhone" name="editPhone" autocomplete="off" />
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Reporting Manager</label>
                  <input type="text" class="form-control form-control-sm" [(ngModel)]="editingEmployee.reportingManager" name="editManager" placeholder="Manager Name" autocomplete="off" />
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Reporting Manager ID</label>
                  <input type="text" class="form-control form-control-sm text-uppercase font-monospace" [(ngModel)]="editingEmployee.reportingManagerId" name="editManagerId" placeholder="Manager Employee Number" autocomplete="off" />
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">System Role</label>
                  <select class="form-select form-select-sm" [(ngModel)]="editingEmployee.role" name="editRole" required>
                    <option value="EMPLOYEE">EMPLOYEE</option>
                    <option value="SUPER_ADMIN">SUPER ADMIN (Reporting Manager)</option>
                    <option value="ADMIN">ADMIN (Master Administrator)</option>
                  </select>
                </div>

                <div class="col-12" *ngIf="editingEmployee.role === 'SUPER_ADMIN' || editingEmployee.role === 'HOD'">
                  <label class="form-label fw-semibold small mb-1 text-dark">Additional Question Bank Categories (Optional)</label>
                  <div class="d-flex flex-wrap gap-2 p-2.5 border rounded-3 bg-light">
                    <label
                      class="form-check form-check-inline mb-0 small"
                      *ngFor="let d of stats?.deptStats"
                      [hidden]="d.department === editingEmployee.department"
                    >
                      <input
                        class="form-check-input"
                        type="checkbox"
                        [checked]="isManagedDept(d.department)"
                        (change)="toggleManagedDept(d.department, $event)"
                      />
                      <span class="form-check-label">{{ d.department }}</span>
                    </label>
                  </div>
                </div>

                <div class="col-12">
                  <label class="form-label fw-semibold small mb-1 text-dark">Reset Password (Optional)</label>
                  <input type="password" class="form-control form-control-sm" [(ngModel)]="editingEmployee.newPassword" name="editPassword" autocomplete="new-password" />
                </div>
              </div>

              <div class="d-flex justify-content-end gap-2 pt-2 border-top">
                <button type="button" class="btn btn-outline-secondary btn-sm px-3 fw-semibold" (click)="showEditUserModal = false">
                  Cancel
                </button>
                <button type="submit" class="btn btn-primary btn-sm px-4 fw-bold shadow-xs d-flex align-items-center gap-1" [disabled]="isSavingEditUser">
                  <span *ngIf="isSavingEditUser" class="spinner-border spinner-border-sm me-1"></span>
                  <i *ngIf="!isSavingEditUser" class="bi bi-check2-circle me-1"></i>
                  <span>{{ isSavingEditUser ? 'Saving...' : 'Save Profile Changes' }}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>

    <!-- Register New User Modal -->
    <div class="modal fade show d-block bg-dark bg-opacity-50" tabIndex="-1" *ngIf="showRegisterUserModal" style="z-index: 1055;">
      <div class="modal-dialog modal-dialog-centered modal-lg">
        <div class="modal-content rounded-4 border-0 shadow-lg">
          <div class="modal-header bg-primary text-white py-3 px-4 rounded-top-4">
            <h5 class="modal-title fw-bold fs-6 d-flex align-items-center gap-2">
              <i class="bi bi-person-plus-fill fs-5"></i>
              Register New Employee User
            </h5>
            <button type="button" class="btn-close btn-close-white" (click)="showRegisterUserModal = false"></button>
          </div>
          <div class="modal-body p-4">
            <div *ngIf="createUserSuccess" class="alert alert-success py-2.5 px-3 small alert-dismissible fade show rounded-3 mb-3">
              <i class="bi bi-check-circle-fill me-1"></i>{{ createUserSuccess }}
            </div>

            <div *ngIf="createUserErr" class="alert alert-danger py-2.5 px-3 small alert-dismissible fade show rounded-3 mb-3">
              <i class="bi bi-exclamation-triangle-fill me-1"></i>{{ createUserErr }}
            </div>

            <form (ngSubmit)="onCreateUser()" autocomplete="off">
              <div class="row g-3 mb-3">
                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Employee ID *</label>
                  <input type="text" class="form-control form-control-sm text-uppercase font-monospace fw-bold" [(ngModel)]="newEmployee.employeeId" name="regEmployeeId" required autocomplete="off" />
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Full Name *</label>
                  <input type="text" class="form-control form-control-sm" [(ngModel)]="newEmployee.name" name="regName" required autocomplete="off" />
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Email Address *</label>
                  <input type="email" class="form-control form-control-sm" [(ngModel)]="newEmployee.email" name="regEmail" required autocomplete="off" />
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Designation</label>
                  <input type="text" class="form-control form-control-sm" [(ngModel)]="newEmployee.designation" name="regDesignation" autocomplete="off" />
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Department *</label>
                  <select class="form-select form-select-sm" [(ngModel)]="newEmployee.department" name="regDept" required>
                    <option *ngFor="let d of stats?.deptStats" [value]="d.department">{{ d.department }}</option>
                  </select>
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Level *</label>
                  <select class="form-select form-select-sm" [(ngModel)]="newEmployee.level" name="regLevel" required>
                    <option value="L1">Level L1</option>
                    <option value="L2">Level L2</option>
                    <option value="L3">Level L3</option>
                  </select>
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Mobile Phone</label>
                  <input type="text" class="form-control form-control-sm" [(ngModel)]="newEmployee.mobilePhone" name="regPhone" autocomplete="off" />
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Reporting Manager</label>
                  <input type="text" class="form-control form-control-sm" [(ngModel)]="newEmployee.reportingManager" name="regManager" placeholder="Manager Name" autocomplete="off" />
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">Reporting Manager ID</label>
                  <input type="text" class="form-control form-control-sm text-uppercase font-monospace" [(ngModel)]="newEmployee.reportingManagerId" name="regManagerId" placeholder="Manager Employee Number" autocomplete="off" />
                </div>

                <div class="col-md-6">
                  <label class="form-label fw-semibold small mb-1 text-dark">System Role</label>
                  <select class="form-select form-select-sm" [(ngModel)]="newEmployee.role" name="regRole" required>
                    <option value="EMPLOYEE">EMPLOYEE</option>
                    <option value="SUPER_ADMIN">SUPER ADMIN (Reporting Manager)</option>
                    <option value="ADMIN">ADMIN (Master Administrator)</option>
                  </select>
                </div>

                <div class="col-12">
                  <label class="form-label fw-semibold small mb-1 text-dark">Password (Optional)</label>
                  <input type="password" class="form-control form-control-sm" [(ngModel)]="newEmployee.password" name="regPassword" autocomplete="new-password" />
                </div>
              </div>

              <div class="d-flex justify-content-end gap-2 pt-2 border-top">
                <button type="button" class="btn btn-outline-secondary btn-sm px-3 fw-semibold" (click)="showRegisterUserModal = false">
                  Cancel
                </button>
                <button type="submit" class="btn btn-primary btn-sm px-4 fw-bold shadow-xs d-flex align-items-center gap-1" [disabled]="isCreatingUser">
                  <span *ngIf="isCreatingUser" class="spinner-border spinner-border-sm me-1"></span>
                  <i *ngIf="!isCreatingUser" class="bi bi-person-check-fill me-1"></i>
                  <span>{{ isCreatingUser ? 'Creating...' : 'Register User' }}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>

    <!-- Re-attempt Authorization Comment Modal -->
    <div class="modal fade show d-block bg-dark bg-opacity-50" tabIndex="-1" *ngIf="showReattemptModal" style="z-index: 1060;">
      <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content rounded-4 border-0 shadow-lg">
          <div class="modal-header bg-warning text-dark py-3 px-4 rounded-top-4">
            <h5 class="modal-title fw-bold fs-6 d-flex align-items-center gap-2">
              <i class="bi bi-arrow-repeat fs-5"></i>
              Authorize Exam Re-attempt (+1 Attempt)
            </h5>
            <button type="button" class="btn-close" (click)="closeReattemptModal()"></button>
          </div>
          <div class="modal-body p-4">
            <!-- Target Employees summary -->
            <div class="mb-3 p-3 bg-light rounded-3 border">
              <small class="text-muted text-uppercase fw-bold d-block mb-1" style="font-size: 0.75rem;">Selected Employee(s):</small>
              <div class="d-flex flex-wrap gap-1.5" style="max-height: 110px; overflow-y: auto;">
                <span class="badge bg-white text-dark border px-2.5 py-1.5 font-monospace" *ngFor="let emp of reattemptTargetEmps">
                  <strong>{{ emp.employeeId }}</strong> - {{ emp.name }} ({{ emp.department }})
                </span>
              </div>
            </div>

            <div *ngIf="reattemptModalErr" class="alert alert-danger py-2 px-3 small rounded-3 mb-3 d-flex align-items-center gap-2">
              <i class="bi bi-exclamation-triangle-fill text-danger fs-6"></i>
              <span>{{ reattemptModalErr }}</span>
            </div>

            <!-- Mandatory Reason Textarea -->
            <div class="mb-3">
              <label class="form-label fw-semibold text-dark small mb-1">
                Reason / Comment for Granting Re-attempt <span class="text-danger">*</span>
              </label>
              <textarea
                class="form-control form-control-sm"
                rows="3"
                placeholder="Enter mandatory reason explaining why re-attempt is authorized (e.g. Technical glitch, power outage, browser interruption)..."
                [(ngModel)]="reattemptComment"
              ></textarea>
              <small class="text-muted fs-7">
                <i class="bi bi-info-circle me-1"></i> A mandatory remark must be logged for audit and department records.
              </small>
            </div>

            <!-- Quick Comment Preset Chips -->
            <div class="mb-3">
              <small class="text-muted d-block mb-1 fw-semibold" style="font-size: 0.75rem;">Quick Reason Presets:</small>
              <div class="d-flex flex-wrap gap-1">
                <button
                  type="button"
                  class="btn btn-outline-secondary btn-sm py-0.5 px-2 rounded-pill"
                  style="font-size: 0.75rem;"
                  (click)="setQuickReason('Technical disconnection / network drop during assessment')"
                >
                  Network Drop
                </button>
                <button
                  type="button"
                  class="btn btn-outline-secondary btn-sm py-0.5 px-2 rounded-pill"
                  style="font-size: 0.75rem;"
                  (click)="setQuickReason('Browser crash / power interruption during test session')"
                >
                  Power / Browser Crash
                </button>
                <button
                  type="button"
                  class="btn btn-outline-secondary btn-sm py-0.5 px-2 rounded-pill"
                  style="font-size: 0.75rem;"
                  (click)="setQuickReason('Accidental submission / system freeze reported')"
                >
                  System Freeze
                </button>
                <button
                  type="button"
                  class="btn btn-outline-secondary btn-sm py-0.5 px-2 rounded-pill"
                  style="font-size: 0.75rem;"
                  (click)="setQuickReason('Authorized by Department HOD for verified medical/emergency leave')"
                >
                  HOD Approval
                </button>
              </div>
            </div>

            <!-- Action Buttons -->
            <div class="d-flex justify-content-end gap-2 pt-2 border-top">
              <button type="button" class="btn btn-outline-secondary btn-sm px-3 fw-semibold" (click)="closeReattemptModal()">
                Cancel
              </button>
              <button
                type="button"
                class="btn btn-warning btn-sm px-4 fw-bold shadow-xs text-dark d-flex align-items-center gap-1"
                [disabled]="isSubmittingReattempt || !reattemptComment.trim()"
                (click)="confirmGrantReattempt()"
              >
                <span *ngIf="isSubmittingReattempt" class="spinner-border spinner-border-sm me-1"></span>
                <i *ngIf="!isSubmittingReattempt" class="bi bi-check2-circle me-1"></i>
                <span>{{ isSubmittingReattempt ? 'Authorizing...' : 'Authorize Re-attempt' }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Error State -->
    <div class="container py-5 text-center" *ngIf="apiError">
      <div class="card border-0 shadow-sm rounded-4 p-5 col-md-6 mx-auto">
        <i class="bi bi-shield-lock-fill display-3 text-warning mb-3"></i>
        <h4 class="fw-bold text-dark">Admin Authentication Required</h4>
        <p class="text-muted mb-4">{{ apiError }}</p>
        <button class="btn btn-primary px-4 py-2 fw-bold" (click)="goToLogin()">
          <i class="bi bi-box-arrow-in-right me-1"></i> Log In as Admin
        </button>
      </div>
    </div>
  `
})
export class AdminDashboardComponent implements OnInit, OnDestroy {
  isDataLoading = false;
  apiError = '';
  activeTab: 'template-upload' | 'user-management' | 'exam-access' | 'attempts' = 'template-upload';

  stats: any = null;
  allAttempts: any[] = [];
  employees: any[] = [];

  // Department Management Search & Filter State
  deptSearchTerm = '';
  deptFilterMode: 'ALL' | 'ACTIVE' | 'EMPTY' = 'ALL';

  // User Directory Search & Filter State
  userSearchTerm = '';
  userDeptFilter = '';
  userLevelFilter = '';
  userRoleFilter = '';
  userPageSize = 25;
  userCurrentPage = 1;

  // Edit User Modal State
  showEditUserModal = false;
  editingEmployee: any = null;
  isSavingEditUser = false;
  editUserSuccess = '';
  editUserErr = '';

  // Register User Modal State
  showRegisterUserModal = false;

  // Exam Access & Single Attempt Control State
  examAccessList: any[] = [];
  selectedEmpIds: Set<string> = new Set();
  examAccessSearchTerm = '';
  examAccessDeptFilter = '';
  examAccessStatusFilter = 'ALL';
  isExamAccessLoading = false;
  isExamAccessAction = false;
  examAccessSuccessMsg = '';
  examAccessErrMsg = '';
  copiedEmpId: string | null = null;

  // Re-attempt Comment Modal State
  showReattemptModal = false;
  reattemptComment = '';
  reattemptModalErr = '';
  isSubmittingReattempt = false;
  reattemptTargetEmps: any[] = [];

  get isFullAdmin(): boolean {
    return this.authService.isFullAdmin();
  }

  get isSuperAdminOrHod(): boolean {
    return this.authService.isSuperAdminOrHod();
  }

  get hodDepartment(): string {
    return this.stats?.hodDepartment || this.authService.getStoredEmployee()?.department || 'I&C';
  }

  isSystemAdmin(emp: any): boolean {
    if (!emp) return false;
    const currentEmp = this.authService.getStoredEmployee();
    if (emp.role === 'ADMIN') return true;
    if (currentEmp && (emp.employeeId === currentEmp.employeeId || (emp._id && emp._id === currentEmp._id))) return true;
    return false;
  }

  get filteredDeptStats(): any[] {
    if (!this.stats?.deptStats) return [];
    return this.stats.deptStats.filter((d: any) => {
      const term = this.deptSearchTerm.toLowerCase().trim();
      const matchesSearch = !term || d.department.toLowerCase().includes(term);
      const matchesFilter =
        this.deptFilterMode === 'ALL' ||
        (this.deptFilterMode === 'ACTIVE' && d.questionCount > 0) ||
        (this.deptFilterMode === 'EMPTY' && d.questionCount === 0);
      return matchesSearch && matchesFilter;
    });
  }

  get filteredEmployees(): any[] {
    if (!this.employees) return [];
    return this.employees.filter((e: any) => {
      const term = this.userSearchTerm.toLowerCase().trim();
      const matchesSearch =
        !term ||
        (e.employeeId && e.employeeId.toLowerCase().includes(term)) ||
        (e.name && e.name.toLowerCase().includes(term)) ||
        (e.email && e.email.toLowerCase().includes(term)) ||
        (e.department && e.department.toLowerCase().includes(term)) ||
        (e.designation && e.designation.toLowerCase().includes(term)) ||
        (e.mobilePhone && e.mobilePhone.toLowerCase().includes(term)) ||
        (e.reportingManager && e.reportingManager.toLowerCase().includes(term)) ||
        (e.reportingManagerId && e.reportingManagerId.toLowerCase().includes(term));
      const matchesDept = !this.userDeptFilter || e.department === this.userDeptFilter;
      const matchesLevel = !this.userLevelFilter || e.level === this.userLevelFilter;
      const matchesRole = !this.userRoleFilter || e.role === this.userRoleFilter;
      return matchesSearch && matchesDept && matchesLevel && matchesRole;
    });
  }

  get paginatedEmployees(): any[] {
    const list = this.filteredEmployees;
    if (this.userPageSize >= 10000) return list;
    const start = (this.userCurrentPage - 1) * this.userPageSize;
    return list.slice(start, start + this.userPageSize);
  }

  get userTotalPages(): number {
    if (this.userPageSize >= 10000) return 1;
    return Math.ceil(this.filteredEmployees.length / this.userPageSize) || 1;
  }

  get dueNextPhaseCount(): number {
    return (this.examAccessList || []).filter((e: any) => e.dueForNextPhase && !e.examAccess?.isLinkActive).length;
  }

  get deptFilteredExamAccessList(): any[] {
    if (!this.examAccessList) return [];
    return this.examAccessList.filter((e: any) => {
      const term = this.examAccessSearchTerm.toLowerCase().trim();
      const matchesSearch =
        !term ||
        e.employeeId.toLowerCase().includes(term) ||
        e.name.toLowerCase().includes(term) ||
        (e.email && e.email.toLowerCase().includes(term)) ||
        (e.designation && e.designation.toLowerCase().includes(term));
      const matchesDept = !this.examAccessDeptFilter || e.department === this.examAccessDeptFilter;
      return matchesSearch && matchesDept;
    });
  }

  get filteredExamAccessList(): any[] {
    return this.deptFilteredExamAccessList.filter((e: any) => {
      const status = e.examAccess?.computedStatus || e.examAccess?.status || 'NOT_ASSIGNED';
      return this.examAccessStatusFilter === 'ALL' || status === this.examAccessStatusFilter;
    });
  }

  countExamStatus(status: string): number {
    return this.deptFilteredExamAccessList.filter(
      (e: any) => (e.examAccess?.computedStatus || e.examAccess?.status) === status
    ).length;
  }

  isAllExamSelected(): boolean {
    const list = this.filteredExamAccessList;
    if (list.length === 0) return false;
    return list.every((e: any) => this.selectedEmpIds.has(e.employeeId));
  }

  // Department Template Selection
  selectedDepartment = 'I&C';
  uploadMode: 'REPLACE' | 'APPEND' = 'REPLACE';

  selectedFile: File | null = null;
  attachedUploadImages: {
    file: File;
    originalFile: File;
    previewUrl: string;
    originalPreviewUrl: string;
    width: number;
    height: number;
    origWidth: number;
    origHeight: number;
    isCropped: boolean;
  }[] = [];
  showCropModal = false;
  activeCropIndex = -1;
  cropSourceUrl = '';
  cropSelection: { x: number; y: number; w: number; h: number } | null = null;
  private isDrawingCrop = false;
  private cropStartX = 0;
  private cropStartY = 0;
  @ViewChild('cropPreviewImg') cropPreviewImgRef?: ElementRef<HTMLImageElement>;
  isUploading = false;
  uploadSuccessMsg = '';
  uploadErrMsg = '';
  showUploadModal = false;

  // Question Bank Password Protection State
  showQbPasswordModal = false;
  qbPasswordInput = '';
  qbPasswordErr = '';
  isVerifyingQbPassword = false;
  showQbPasswordText = false;
  verifiedQbPassword = '';
  pendingQbAction: { type: 'UPLOAD' | 'EXPORT' | 'EXCEL_TEMPLATE' | 'WORD_TEMPLATE'; dept: string } | null = null;

  // Bulk Employee Excel Upload State
  showEmpUploadModal = false;
  selectedEmpFile: File | null = null;
  isEmpUploading = false;
  empUploadSuccessMsg = '';
  empUploadErrMsg = '';

  // New Employee Registration Form State
  newEmployee = {
    employeeId: '',
    name: '',
    email: '',
    designation: '',
    department: 'I&C',
    level: 'L1',
    mobilePhone: '',
    reportingManager: '',
    reportingManagerId: '',
    role: 'EMPLOYEE',
    password: '',
  };
  isCreatingUser = false;
  createUserSuccess = '';
  createUserErr = '';

  constructor(
    private adminService: AdminService,
    private authService: AuthService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    if (this.isSuperAdminOrHod) {
      if (this.activeTab === 'user-management') {
        this.activeTab = 'template-upload';
      }
      this.selectedDepartment = this.hodDepartment;
      this.examAccessDeptFilter = this.hodDepartment;
    }
    this.refreshDashboardData();
  }

  refreshDashboardData(): void {
    this.isDataLoading = true;
    this.apiError = '';

    this.adminService.getStats().subscribe({
      next: (res) => {
        this.stats = res;
        this.isDataLoading = false;
        if (this.isSuperAdminOrHod && res?.hodDepartment) {
          this.selectedDepartment = res.hodDepartment;
          this.examAccessDeptFilter = res.hodDepartment;
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error fetching admin stats:', err);
        this.isDataLoading = false;
        this.apiError = err.error?.message || 'Access denied or session expired. Please log in as Admin.';
        this.cdr.detectChanges();
      },
    });

    this.adminService.getAllAttempts().subscribe({
      next: (res) => {
        this.allAttempts = res || [];
        this.buildGroupedAttempts();
        this.cdr.detectChanges();
      },
      error: () => {},
    });
    this.adminService.getEmployees().subscribe({
      next: (res) => {
        this.employees = res;
        this.cdr.detectChanges();
      },
      error: () => {},
    });

    this.loadExamAccessList();
  }

  openUploadModal(dept: string): void {
    const targetDept = dept || this.hodDepartment;
    this.requestQbPassword('UPLOAD', targetDept);
  }

  requestQbPassword(type: 'UPLOAD' | 'EXPORT' | 'EXCEL_TEMPLATE' | 'WORD_TEMPLATE', dept: string): void {
    this.pendingQbAction = { type, dept };
    this.qbPasswordInput = '';
    this.qbPasswordErr = '';
    this.showQbPasswordText = false;
    this.isVerifyingQbPassword = false;
    this.showQbPasswordModal = true;
  }

  closeQbPasswordModal(): void {
    this.showQbPasswordModal = false;
    this.qbPasswordInput = '';
    this.qbPasswordErr = '';
    this.pendingQbAction = null;
  }

  getPendingQbActionLabel(): string {
    switch (this.pendingQbAction?.type) {
      case 'UPLOAD':
        return 'upload questions';
      case 'EXPORT':
        return 'export active questions';
      case 'EXCEL_TEMPLATE':
        return 'download Excel template';
      case 'WORD_TEMPLATE':
        return 'download Word template';
      default:
        return 'access question bank';
    }
  }

  confirmQbPassword(): void {
    const password = this.qbPasswordInput.trim();
    if (!password || !this.pendingQbAction) return;

    this.isVerifyingQbPassword = true;
    this.qbPasswordErr = '';

    this.adminService.verifyQuestionBankPassword(password).subscribe({
      next: () => {
        this.isVerifyingQbPassword = false;
        this.verifiedQbPassword = password;
        const action = this.pendingQbAction;
        this.showQbPasswordModal = false;
        this.qbPasswordInput = '';
        this.pendingQbAction = null;

        if (!action) return;
        if (action.type === 'UPLOAD') {
          this.selectedDepartment = action.dept;
          this.selectedFile = null;
          this.clearAttachedUploadImages();
          this.uploadSuccessMsg = '';
          this.uploadErrMsg = '';
          this.showUploadModal = true;
        } else if (action.type === 'EXPORT') {
          this.executeExportActiveQuestions(action.dept, password);
        } else if (action.type === 'EXCEL_TEMPLATE') {
          this.executeDownloadExcelTemplate(action.dept, password);
        } else if (action.type === 'WORD_TEMPLATE') {
          this.executeDownloadWordTemplate(action.dept, password);
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isVerifyingQbPassword = false;
        this.qbPasswordErr = err.error?.message || 'Invalid Question Bank password. Access denied.';
        this.cdr.detectChanges();
      },
    });
  }

  goToLogin(): void {
    this.authService.logout();
    this.router.navigate(['/login']);
  }

  openRegisterUserModal(): void {
    this.newEmployee = {
      employeeId: '',
      name: '',
      email: '',
      designation: '',
      department: 'I&C',
      level: 'L1',
      mobilePhone: '',
      reportingManager: '',
      reportingManagerId: '',
      role: 'EMPLOYEE',
      password: '',
    };
    this.createUserSuccess = '';
    this.createUserErr = '';
    this.showRegisterUserModal = true;
  }

  onCreateUser(): void {
    if (!this.newEmployee.employeeId || !this.newEmployee.name || !this.newEmployee.email) {
      this.createUserErr = 'Please fill out all required fields (Employee ID, Name, Email).';
      return;
    }

    // Default password to Employee ID if left blank
    if (!this.newEmployee.password || !this.newEmployee.password.trim()) {
      this.newEmployee.password = this.newEmployee.employeeId.trim();
    }

    this.isCreatingUser = true;
    this.createUserSuccess = '';
    this.createUserErr = '';

    this.adminService.createEmployee(this.newEmployee).subscribe({
      next: (res) => {
        this.isCreatingUser = false;
        this.createUserSuccess = res.message || 'User registered successfully!';
        this.newEmployee = {
          employeeId: '',
          name: '',
          email: '',
          designation: '',
          department: 'I&C',
          level: 'L1',
          mobilePhone: '',
          reportingManager: '',
          reportingManagerId: '',
          role: 'EMPLOYEE',
          password: '',
        };
        this.refreshDashboardData();
        setTimeout(() => {
          this.showRegisterUserModal = false;
          this.createUserSuccess = '';
          this.cdr.detectChanges();
        }, 1200);
      },
      error: (err) => {
        this.isCreatingUser = false;
        this.createUserErr = err.error?.message || 'Failed to create user profile.';
        this.cdr.detectChanges();
      },
    });
  }

  openEditUserModal(emp: any): void {
    this.editingEmployee = {
      _id: emp._id,
      employeeId: emp.employeeId,
      name: emp.name || '',
      email: emp.email || '',
      department: emp.department || 'I&C',
      level: emp.level || 'L1',
      designation: emp.designation || '',
      mobilePhone: emp.mobilePhone || '',
      reportingManager: emp.reportingManager || '',
      reportingManagerId: emp.reportingManagerId || '',
      managedDepartments: Array.isArray(emp.managedDepartments) ? [...emp.managedDepartments] : [],
      role: emp.role || 'EMPLOYEE',
      newPassword: '',
    };
    this.editUserSuccess = '';
    this.editUserErr = '';
    this.showEditUserModal = true;
  }

  isManagedDept(dept: string): boolean {
    return Array.isArray(this.editingEmployee?.managedDepartments) && this.editingEmployee.managedDepartments.includes(dept);
  }

  toggleManagedDept(dept: string, event: any): void {
    if (!this.editingEmployee) return;
    if (!Array.isArray(this.editingEmployee.managedDepartments)) {
      this.editingEmployee.managedDepartments = [];
    }
    if (event.target.checked) {
      if (!this.editingEmployee.managedDepartments.includes(dept)) {
        this.editingEmployee.managedDepartments.push(dept);
      }
    } else {
      this.editingEmployee.managedDepartments = this.editingEmployee.managedDepartments.filter((d: string) => d !== dept);
    }
  }

  onSaveEditUser(): void {
    if (!this.editingEmployee || !this.editingEmployee.name || !this.editingEmployee.email) {
      this.editUserErr = 'Full Name and Email Address are required.';
      return;
    }

    this.isSavingEditUser = true;
    this.editUserSuccess = '';
    this.editUserErr = '';

    const payload: any = {
      name: this.editingEmployee.name,
      email: this.editingEmployee.email,
      department: this.editingEmployee.department,
      level: this.editingEmployee.level,
      designation: this.editingEmployee.designation,
      mobilePhone: this.editingEmployee.mobilePhone,
      reportingManager: this.editingEmployee.reportingManager,
      reportingManagerId: this.editingEmployee.reportingManagerId,
      managedDepartments: this.editingEmployee.managedDepartments || [],
      role: this.editingEmployee.role,
    };
    if (this.editingEmployee.newPassword && this.editingEmployee.newPassword.trim()) {
      payload.password = this.editingEmployee.newPassword.trim();
    }

    this.adminService.updateEmployee(this.editingEmployee._id, payload).subscribe({
      next: (res) => {
        this.isSavingEditUser = false;
        this.editUserSuccess = res.message || 'Profile updated successfully!';
        this.refreshDashboardData();
        setTimeout(() => {
          this.showEditUserModal = false;
          this.editingEmployee = null;
          this.editUserSuccess = '';
          this.cdr.detectChanges();
        }, 1200);
      },
      error: (err) => {
        this.isSavingEditUser = false;
        this.editUserErr = err.error?.message || 'Failed to update user profile.';
        this.cdr.detectChanges();
      },
    });
  }

  onDeleteUser(emp: any): void {
    if (confirm(`Are you sure you want to delete user ${emp.name} (${emp.employeeId})?`)) {
      this.adminService.deleteEmployee(emp._id).subscribe({
        next: (res) => {
          alert(res.message);
          this.refreshDashboardData();
        },
        error: (err) => alert(err.error?.message || 'Error deleting employee.'),
      });
    }
  }

  exportActiveQuestions(dept?: string): void {
    const targetDept = dept || this.selectedDepartment;
    this.requestQbPassword('EXPORT', targetDept);
  }

  private executeExportActiveQuestions(targetDept: string, password: string): void {
    this.adminService.exportQuestionsData(targetDept, password).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const safeDept = targetDept.replace(/[^a-zA-Z0-9]/g, '_');
        a.download = `${safeDept}_Active_Questions.xlsx`;
        a.click();
        window.URL.revokeObjectURL(url);
      },
      error: () => alert('Failed to export active question data. Invalid Question Bank password or session expired.'),
    });
  }

  downloadExcelTemplate(dept?: string): void {
    const targetDept = dept || this.selectedDepartment;
    this.requestQbPassword('EXCEL_TEMPLATE', targetDept);
  }

  private executeDownloadExcelTemplate(targetDept: string, password: string): void {
    this.adminService.downloadExcelTemplate(targetDept, password).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const safeDept = targetDept.replace(/[^a-zA-Z0-9]/g, '_');
        a.download = `${safeDept}_Question_Template.xlsx`;
        a.click();
        window.URL.revokeObjectURL(url);
      },
      error: () => alert('Failed to download Excel template. Invalid Question Bank password or session expired.'),
    });
  }

  downloadWordTemplate(dept?: string): void {
    const targetDept = dept || this.selectedDepartment;
    this.requestQbPassword('WORD_TEMPLATE', targetDept);
  }

  private executeDownloadWordTemplate(targetDept: string, password: string): void {
    this.adminService.downloadWordTemplate(targetDept, password).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const safeDept = targetDept.replace(/[^a-zA-Z0-9]/g, '_');
        a.download = `${safeDept}_Question_Template.docx`;
        a.click();
        window.URL.revokeObjectURL(url);
      },
      error: () => alert('Failed to download Word template. Invalid Question Bank password or session expired.'),
    });
  }

  onFileSelected(event: any): void {
    const file = event.target.files[0];
    if (file && (file.name.toLowerCase().endsWith('.xlsx') || file.name.toLowerCase().endsWith('.xls'))) {
      this.selectedFile = file;
      this.uploadErrMsg = '';
    } else {
      this.selectedFile = null;
      this.uploadErrMsg = 'Please select a valid Excel (.xlsx or .xls) file.';
    }
  }

  ngOnDestroy(): void {
    this.clearAttachedUploadImages();
  }

  closeUploadModal(): void {
    this.closeCropModal();
    this.clearAttachedUploadImages();
    this.showUploadModal = false;
  }

  onQuestionImagesSelected(event: any): void {
    const files: FileList | null = event.target?.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file) => {
      if (!file.type.startsWith('image/')) return;
      const previewUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        this.attachedUploadImages.push({
          file,
          originalFile: file,
          previewUrl,
          originalPreviewUrl: previewUrl,
          width: img.naturalWidth,
          height: img.naturalHeight,
          origWidth: img.naturalWidth,
          origHeight: img.naturalHeight,
          isCropped: false,
        });
        this.cdr.detectChanges();
      };
      img.src = previewUrl;
    });

    if (event.target) {
      event.target.value = '';
    }
  }

  removeAttachedImage(idx: number): void {
    const item = this.attachedUploadImages[idx];
    if (!item) return;
    if (item.previewUrl !== item.originalPreviewUrl) {
      URL.revokeObjectURL(item.previewUrl);
    }
    URL.revokeObjectURL(item.originalPreviewUrl);
    this.attachedUploadImages.splice(idx, 1);
  }

  private clearAttachedUploadImages(): void {
    for (const item of this.attachedUploadImages) {
      if (item.previewUrl !== item.originalPreviewUrl) {
        URL.revokeObjectURL(item.previewUrl);
      }
      URL.revokeObjectURL(item.originalPreviewUrl);
    }
    this.attachedUploadImages = [];
  }

  get activeCropImage() {
    return this.activeCropIndex >= 0 ? this.attachedUploadImages[this.activeCropIndex] : null;
  }

  get cropOutputSize(): { width: number; height: number } | null {
    const imgEl = this.cropPreviewImgRef?.nativeElement;
    const item = this.activeCropImage;
    if (!imgEl || !item || !this.cropSelection || imgEl.clientWidth === 0 || imgEl.clientHeight === 0) return null;
    const scaleX = item.origWidth / imgEl.clientWidth;
    const scaleY = item.origHeight / imgEl.clientHeight;
    return {
      width: Math.max(1, Math.round(this.cropSelection.w * scaleX)),
      height: Math.max(1, Math.round(this.cropSelection.h * scaleY)),
    };
  }

  openCropModal(idx: number): void {
    const item = this.attachedUploadImages[idx];
    if (!item) return;
    this.activeCropIndex = idx;
    this.cropSourceUrl = item.originalPreviewUrl;
    this.cropSelection = null;
    this.isDrawingCrop = false;
    this.showCropModal = true;
  }

  closeCropModal(): void {
    this.showCropModal = false;
    this.activeCropIndex = -1;
    this.cropSelection = null;
    this.isDrawingCrop = false;
  }

  clearCropSelection(): void {
    this.cropSelection = null;
  }

  onCropPointerDown(event: PointerEvent): void {
    const imgEl = this.cropPreviewImgRef?.nativeElement;
    if (!imgEl) return;
    const rect = imgEl.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, event.clientY - rect.top));
    this.isDrawingCrop = true;
    this.cropStartX = x;
    this.cropStartY = y;
    this.cropSelection = { x, y, w: 0, h: 0 };
  }

  onCropPointerMove(event: PointerEvent): void {
    if (!this.isDrawingCrop) return;
    const imgEl = this.cropPreviewImgRef?.nativeElement;
    if (!imgEl) return;
    const rect = imgEl.getBoundingClientRect();
    const curX = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
    const curY = Math.max(0, Math.min(rect.height, event.clientY - rect.top));
    this.cropSelection = {
      x: Math.min(this.cropStartX, curX),
      y: Math.min(this.cropStartY, curY),
      w: Math.abs(curX - this.cropStartX),
      h: Math.abs(curY - this.cropStartY),
    };
  }

  onCropPointerUp(): void {
    this.isDrawingCrop = false;
  }

  applyFullResCrop(): void {
    const imgEl = this.cropPreviewImgRef?.nativeElement;
    const item = this.activeCropImage;
    if (!imgEl || !item || !this.cropSelection || imgEl.clientWidth === 0 || imgEl.clientHeight === 0) return;

    const scaleX = item.origWidth / imgEl.clientWidth;
    const scaleY = item.origHeight / imgEl.clientHeight;
    const sx = Math.max(0, Math.round(this.cropSelection.x * scaleX));
    const sy = Math.max(0, Math.round(this.cropSelection.y * scaleY));
    const sw = Math.max(1, Math.min(item.origWidth - sx, Math.round(this.cropSelection.w * scaleX)));
    const sh = Math.max(1, Math.min(item.origHeight - sy, Math.round(this.cropSelection.h * scaleY)));

    const sourceImg = new Image();
    sourceImg.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sourceImg, sx, sy, sw, sh, 0, 0, sw, sh);

      canvas.toBlob((blob) => {
        if (!blob) return;
        const croppedFile = new File([blob], item.originalFile.name, { type: 'image/png' });
        if (item.previewUrl !== item.originalPreviewUrl) {
          URL.revokeObjectURL(item.previewUrl);
        }
        item.file = croppedFile;
        item.previewUrl = URL.createObjectURL(croppedFile);
        item.width = sw;
        item.height = sh;
        item.isCropped = true;
        this.closeCropModal();
        this.cdr.detectChanges();
      }, 'image/png');
    };
    sourceImg.src = item.originalPreviewUrl;
  }

  resetImageCrop(idx: number): void {
    const item = this.attachedUploadImages[idx];
    if (!item) return;
    if (item.previewUrl !== item.originalPreviewUrl) {
      URL.revokeObjectURL(item.previewUrl);
    }
    item.file = item.originalFile;
    item.previewUrl = item.originalPreviewUrl;
    item.width = item.origWidth;
    item.height = item.origHeight;
    item.isCropped = false;
  }

  uploadTemplateFile(): void {
    if (!this.selectedFile) return;

    this.isUploading = true;
    this.uploadSuccessMsg = '';
    this.uploadErrMsg = '';

    const imageFiles = this.attachedUploadImages.map((item) => item.file);

    this.adminService
      .uploadTemplateFile(this.selectedFile, this.selectedDepartment, this.uploadMode, this.verifiedQbPassword, imageFiles)
      .subscribe({
        next: (res) => {
          this.isUploading = false;
          this.uploadSuccessMsg = res.message;
          this.selectedFile = null;
          this.clearAttachedUploadImages();
          this.refreshDashboardData();
          setTimeout(() => {
            this.showUploadModal = false;
          }, 1500);
        },
        error: (err) => {
          this.isUploading = false;
          this.uploadErrMsg = err.error?.message || 'Error processing template file. Check format.';
        },
      });
  }

  openEmpUploadModal(): void {
    this.selectedEmpFile = null;
    this.empUploadSuccessMsg = '';
    this.empUploadErrMsg = '';
    this.showEmpUploadModal = true;
  }

  downloadEmployeeTemplate(): void {
    this.adminService.downloadEmployeeTemplate().subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'Employee_Import_Template.xlsx';
        a.click();
        window.URL.revokeObjectURL(url);
      },
      error: () => alert('Failed to download Employee template. Make sure you are logged in as Admin.'),
    });
  }

  onEmpFileSelected(event: any): void {
    const file = event.target.files[0];
    if (file && (file.name.endsWith('.xlsx') || file.name.endsWith('.xls'))) {
      this.selectedEmpFile = file;
      this.empUploadErrMsg = '';
    } else {
      this.selectedEmpFile = null;
      this.empUploadErrMsg = 'Please select a valid Excel (.xlsx) file.';
    }
  }

  uploadEmployeeExcel(): void {
    if (!this.selectedEmpFile) return;

    this.isEmpUploading = true;
    this.empUploadSuccessMsg = '';
    this.empUploadErrMsg = '';

    this.adminService.uploadEmployeeExcel(this.selectedEmpFile).subscribe({
      next: (res) => {
        this.isEmpUploading = false;
        this.empUploadSuccessMsg = res.message;
        this.selectedEmpFile = null;
        this.refreshDashboardData();
        setTimeout(() => {
          this.showEmpUploadModal = false;
        }, 1800);
      },
      error: (err) => {
        this.isEmpUploading = false;
        this.empUploadErrMsg = err.error?.message || 'Error processing Employee Excel file.';
      },
    });
  }

  // Exam Access & Attempt Control Methods
  loadExamAccessList(): void {
    this.isExamAccessLoading = true;
    this.adminService.getExamAccessList().subscribe({
      next: (res) => {
        this.examAccessList = res || [];
        this.isExamAccessLoading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to load exam access roster:', err);
        this.isExamAccessLoading = false;
        this.cdr.detectChanges();
      },
    });
  }

  toggleSelectAllExam(event: any): void {
    const checked = event.target.checked;
    if (checked) {
      this.filteredExamAccessList.forEach((e: any) => this.selectedEmpIds.add(e.employeeId));
    } else {
      this.filteredExamAccessList.forEach((e: any) => this.selectedEmpIds.delete(e.employeeId));
    }
    this.cdr.detectChanges();
  }

  toggleSelectEmp(empId: string): void {
    if (this.selectedEmpIds.has(empId)) {
      this.selectedEmpIds.delete(empId);
    } else {
      this.selectedEmpIds.add(empId);
    }
    this.cdr.detectChanges();
  }

  enableSelectedExamLinks(): void {
    if (this.selectedEmpIds.size === 0) return;
    const ids = Array.from(this.selectedEmpIds);
    this.isExamAccessAction = true;
    this.examAccessSuccessMsg = '';
    this.examAccessErrMsg = '';

    this.adminService.enableExamLinks(ids).subscribe({
      next: (res) => {
        this.examAccessSuccessMsg = res.message || `Exam link enabled for ${ids.length} employee(s) (1 attempt allowed)!`;
        this.selectedEmpIds.clear();
        this.isExamAccessAction = false;
        this.loadExamAccessList();
      },
      error: (err) => {
        this.examAccessErrMsg = err.error?.message || 'Failed to enable exam links.';
        this.isExamAccessAction = false;
        this.cdr.detectChanges();
      },
    });
  }

  // Modal-based Grant Re-attempt Handlers (Mandatory Reason Enforced)
  openGrantReattemptModal(emp: any): void {
    this.reattemptTargetEmps = [emp];
    this.reattemptComment = '';
    this.reattemptModalErr = '';
    this.showReattemptModal = true;
    this.cdr.detectChanges();
  }

  openBulkGrantReattemptModal(): void {
    if (this.selectedEmpIds.size === 0) return;
    const targets = this.examAccessList.filter((e: any) => this.selectedEmpIds.has(e.employeeId));
    this.reattemptTargetEmps = targets;
    this.reattemptComment = '';
    this.reattemptModalErr = '';
    this.showReattemptModal = true;
    this.cdr.detectChanges();
  }

  closeReattemptModal(): void {
    this.showReattemptModal = false;
    this.reattemptComment = '';
    this.reattemptModalErr = '';
    this.reattemptTargetEmps = [];
    this.cdr.detectChanges();
  }

  setQuickReason(reason: string): void {
    this.reattemptComment = reason;
    this.cdr.detectChanges();
  }

  confirmGrantReattempt(): void {
    const trimmed = (this.reattemptComment || '').trim();
    if (!trimmed) {
      this.reattemptModalErr = 'A comment / reason is mandatory to authorize a re-attempt.';
      return;
    }
    if (this.reattemptTargetEmps.length === 0) {
      this.reattemptModalErr = 'No employees selected for re-attempt authorization.';
      return;
    }

    const ids = this.reattemptTargetEmps.map((e) => e.employeeId);
    this.isSubmittingReattempt = true;
    this.reattemptModalErr = '';

    this.adminService.grantReattempt(ids, trimmed).subscribe({
      next: (res) => {
        this.isSubmittingReattempt = false;
        this.showReattemptModal = false;
        this.examAccessSuccessMsg = res.message || `Re-attempt authorized for ${ids.length} employee(s)!`;
        this.selectedEmpIds.clear();
        this.reattemptTargetEmps = [];
        this.reattemptComment = '';
        this.loadExamAccessList();
      },
      error: (err) => {
        this.isSubmittingReattempt = false;
        this.reattemptModalErr = err.error?.message || 'Failed to authorize re-attempt.';
        this.cdr.detectChanges();
      },
    });
  }

  revokeSelectedExamLinks(): void {
    if (this.selectedEmpIds.size === 0) return;
    const ids = Array.from(this.selectedEmpIds);
    this.isExamAccessAction = true;
    this.examAccessSuccessMsg = '';
    this.examAccessErrMsg = '';

    this.adminService.revokeExamLink(ids).subscribe({
      next: (res) => {
        this.examAccessSuccessMsg = res.message || `Access revoked for ${ids.length} selected employee(s).`;
        this.selectedEmpIds.clear();
        this.isExamAccessAction = false;
        this.loadExamAccessList();
      },
      error: (err) => {
        this.examAccessErrMsg = err.error?.message || 'Failed to revoke exam link.';
        this.isExamAccessAction = false;
        this.cdr.detectChanges();
      },
    });
  }

  enableExamLinkSingle(emp: any): void {
    this.examAccessSuccessMsg = '';
    this.examAccessErrMsg = '';
    this.adminService.enableExamLinks([emp.employeeId]).subscribe({
      next: (res) => {
        this.examAccessSuccessMsg = `Exam link enabled for ${emp.name} (${emp.employeeId})!`;
        this.loadExamAccessList();
      },
      error: (err) => {
        this.examAccessErrMsg = err.error?.message || 'Failed to enable link.';
        this.cdr.detectChanges();
      },
    });
  }

  revokeExamLinkSingle(emp: any): void {
    this.examAccessSuccessMsg = '';
    this.examAccessErrMsg = '';
    this.adminService.revokeExamLink(emp.employeeId).subscribe({
      next: (res) => {
        this.examAccessSuccessMsg = `Exam access revoked for ${emp.name}.`;
        this.loadExamAccessList();
      },
      error: (err) => {
        this.examAccessErrMsg = err.error?.message || 'Failed to revoke access.';
        this.cdr.detectChanges();
      },
    });
  }

  canGrantReattempt(emp: any): boolean {
    if (this.isFullAdmin) return true;
    const superCount = emp?.examAccess?.superAdminReattemptCount || 0;
    const used = emp?.examAccess?.attemptsUsed || 0;
    return superCount < 1 && used < 2;
  }

  groupedAttempts: any[] = [];
  expandedMonthKeys = new Set<string>();
  resultMonthFolders: { key: string; label: string; count: number; passedCount: number; groups: any[] }[] = [];
  isExportingResults = false;

  private getAttemptMonthKey(attempt: any): string {
    const raw = attempt?.completedAt || attempt?.createdAt;
    if (!raw) return 'other';
    const d = new Date(raw);
    if (isNaN(d.getTime())) return 'other';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  isMonthExpanded(monthKey: string): boolean {
    return this.expandedMonthKeys.has(monthKey);
  }

  toggleMonthFolder(monthKey: string): void {
    if (this.expandedMonthKeys.has(monthKey)) {
      this.expandedMonthKeys.delete(monthKey);
    } else {
      this.expandedMonthKeys.add(monthKey);
    }
  }

  private groupAttemptsByEmployee(attempts: any[]): any[] {
    const map = new Map<string, any>();
    for (const attempt of attempts) {
      const key = attempt.employeeId || attempt.employeeName || attempt._id;
      if (!map.has(key)) {
        map.set(key, {
          employeeId: attempt.employeeId,
          employeeName: attempt.employeeName,
          latestAttempt: attempt,
          attempts: [attempt],
          expanded: false,
        });
      } else {
        map.get(key).attempts.push(attempt);
      }
    }
    return Array.from(map.values());
  }

  buildGroupedAttempts(): void {
    const byMonth = new Map<string, any[]>();
    for (const attempt of this.allAttempts || []) {
      const k = this.getAttemptMonthKey(attempt);
      if (!byMonth.has(k)) byMonth.set(k, []);
      byMonth.get(k)!.push(attempt);
    }
    const keys = Array.from(byMonth.keys()).sort((a, b) => b.localeCompare(a));
    this.resultMonthFolders = keys.map((k) => {
      const list = byMonth.get(k) || [];
      let label = k;
      if (/^\d{4}-\d{2}$/.test(k)) {
        const [y, m] = k.split('-').map(Number);
        label = new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      }
      return {
        key: k,
        label,
        count: list.length,
        passedCount: list.filter((a: any) => a?.status === 'PASSED').length,
        groups: this.groupAttemptsByEmployee(list),
      };
    });
    this.groupedAttempts = this.groupAttemptsByEmployee(this.allAttempts || []);
  }

  isMonthAllPassedSelected(mf: { groups: any[] }): boolean {
    const passed = (mf.groups || [])
      .map((g: any) => g.latestAttempt)
      .filter((a: any) => a?.status === 'PASSED');
    if (passed.length === 0) return false;
    return passed.every((a: any) => this.selectedPassedAttemptIds.has(a._id));
  }

  toggleSelectMonthPassed(mf: { groups: any[] }, event: any): void {
    const checked = !!event?.target?.checked;
    for (const g of mf.groups || []) {
      for (const a of g.attempts || []) {
        if (a?.status === 'PASSED') {
          if (checked) this.selectedPassedAttemptIds.add(a._id);
          else this.selectedPassedAttemptIds.delete(a._id);
        }
      }
    }
  }

  exportResultsExcel(monthKey = 'all'): void {
    this.isExportingResults = true;
    this.adminService.exportExamResultsExcel(monthKey).subscribe({
      next: (blob) => {
        this.isExportingResults = false;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        const tag = monthKey && monthKey !== 'all' ? monthKey : 'All';
        link.download = `Exam_Results_${tag}.xlsx`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isExportingResults = false;
        alert(err.error?.message || 'Failed to export exam results.');
        this.cdr.detectChanges();
      },
    });
  }

  toggleCertificateApproval(attempt: any, approved: boolean): void {
    this.adminService.setCertificateApproval(attempt._id, approved).subscribe({
      next: (res) => {
        attempt.certificateApproved = approved;
        attempt.certificateApprovedBy = res.attempt?.certificateApprovedBy || '';
        this.cdr.detectChanges();
      },
      error: (err) => {
        alert(err.error?.message || 'Failed to update certificate approval.');
      },
    });
  }

  showSnapshotsModal = false;
  snapshotAttempt: any = null;

  openSnapshotsModal(attempt: any): void {
    this.snapshotAttempt = attempt;
    this.showSnapshotsModal = true;
  }

  resolveSnapUrl(url: string): string {
    if (!url) return '';
    const apiBase = ((window as any).runtimeConfig?.apiUrl || '/api').replace(/\/api\/?$/, '');
    const relativeMatch = url.match(/\/uploads\/images\/[^/?#]+/i);
    return relativeMatch ? `${apiBase}${relativeMatch[0]}` : url;
  }

  selectedPassedAttemptIds = new Set<string>();
  isDownloadingZip = false;
  showCertificateModal = false;
  certificateModalAttempt: any = null;
  certificatePreviewUrl = '';
  isGeneratingCertPreview = false;

  toggleAttemptSelection(attemptId: string): void {
    if (this.selectedPassedAttemptIds.has(attemptId)) {
      this.selectedPassedAttemptIds.delete(attemptId);
    } else {
      this.selectedPassedAttemptIds.add(attemptId);
    }
  }

  isAllPassedAttemptsSelected(): boolean {
    const passed = (this.groupedAttempts || [])
      .map((g: any) => g.latestAttempt)
      .filter((a: any) => a?.status === 'PASSED');
    if (passed.length === 0) return false;
    return passed.every((a: any) => this.selectedPassedAttemptIds.has(a._id));
  }

  toggleSelectAllPassedAttempts(event: any): void {
    const checked = !!event?.target?.checked;
    if (checked) {
      for (const a of this.allAttempts || []) {
        if (a?.status === 'PASSED') {
          this.selectedPassedAttemptIds.add(a._id);
        }
      }
    } else {
      this.selectedPassedAttemptIds.clear();
    }
  }

  async openCertificateModal(attempt: any): Promise<void> {
    this.certificateModalAttempt = attempt;
    this.certificatePreviewUrl = '';
    this.isGeneratingCertPreview = true;
    this.showCertificateModal = true;
    this.cdr.detectChanges();
    try {
      this.certificatePreviewUrl = await createCertificateDataUrl(attempt);
    } finally {
      this.isGeneratingCertPreview = false;
      this.cdr.detectChanges();
    }
  }

  downloadSingleCertificate(attempt: any): void {
    if (attempt) {
      downloadCertificatePng(attempt);
    }
  }

  async downloadSelectedCertificatesZip(): Promise<void> {
    const selected = (this.allAttempts || []).filter(
      (a: any) => a?.status === 'PASSED' && this.selectedPassedAttemptIds.has(a._id)
    );
    if (selected.length === 0) return;
    this.isDownloadingZip = true;
    this.cdr.detectChanges();
    try {
      await downloadCertificatesZip(selected);
    } finally {
      this.isDownloadingZip = false;
      this.cdr.detectChanges();
    }
  }
}
